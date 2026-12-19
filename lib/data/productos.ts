import "server-only";
import { db } from "../db";
import { stockSql } from "../sucursales";

export type Producto = {
  id: number;
  codigo: string;
  codigo_barras: string | null;
  nombre: string;
  descripcion: string | null;
  marca_id: number | null;
  modelo: string | null;
  categoria_id: number | null;
  proveedor_id: number | null;
  unidad: string;
  largo: number | null;
  ancho: number | null;
  alto: number | null;
  unidad_medida: string;
  color: string | null;
  talla: string | null;
  grupo_id: number | null;
  material: string | null;
  peso: number | null;
  precio_costo: number;
  precio_venta: number;
  stock: number;
  stock_minimo: number;
  ubicacion: string | null;
  controla_vencimiento: number;
  imagen: string | null;
  activo: number;
  creado_en: string;
  actualizado_en: string;
  // nombres de catálogos (JOIN)
  marca: string | null;
  categoria: string | null;
  proveedor: string | null;
  /** Nombre de la prenda sin talla ni color (solo si tiene tallas/colores). */
  grupo_nombre: string | null;
};

export type FiltrosProductos = {
  /** Stock de esta sucursal; null = el total de todas. */
  sucursal: number | null;
  q?: string;
  categoria?: number;
  marca?: number;
  estado?: "activos" | "inactivos" | "bajo" | "agotados" | "todos";
  pagina?: number;
};

export const POR_PAGINA = 50;

/** `stock` sale de la sucursal pedida (o el total). Va después de p.* para reemplazar p.stock. */
const selectBase = (sucursal: number | null) => `
  SELECT p.*, ${stockSql(sucursal)} AS stock, m.nombre AS marca, c.nombre AS categoria, pr.nombre AS proveedor, g.nombre AS grupo_nombre
  FROM productos p
  LEFT JOIN marcas m       ON m.id = p.marca_id
  LEFT JOIN categorias c   ON c.id = p.categoria_id
  LEFT JOIN proveedores pr ON pr.id = p.proveedor_id
  LEFT JOIN grupos_variantes g ON g.id = p.grupo_id
`;

/** Construye una condición de búsqueda por palabras: cada palabra debe aparecer en algún campo. */
function condicionBusqueda(q: string, params: unknown[]): string {
  const palabras = q.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  return palabras
    .map((w) => {
      const like = `%${w}%`;
      params.push(like, like, like, like, like, like);
      return `(p.nombre LIKE ? OR p.codigo LIKE ? OR IFNULL(p.codigo_barras,'') LIKE ?
               OR IFNULL(p.modelo,'') LIKE ? OR IFNULL(m.nombre,'') LIKE ? OR IFNULL(p.descripcion,'') LIKE ?)`;
    })
    .join(" AND ");
}

export function buscarProductos(f: FiltrosProductos): { productos: Producto[]; total: number } {
  const where: string[] = [];
  const params: unknown[] = [];
  const S = stockSql(f.sucursal);

  switch (f.estado ?? "activos") {
    case "activos":
      where.push("p.activo = 1");
      break;
    case "inactivos":
      where.push("p.activo = 0");
      break;
    case "bajo":
      where.push(`p.activo = 1 AND ${S} <= p.stock_minimo`);
      break;
    case "agotados":
      where.push(`p.activo = 1 AND ${S} <= 0`);
      break;
  }
  if (f.q?.trim()) where.push(condicionBusqueda(f.q, params));
  if (f.categoria) {
    where.push("p.categoria_id = ?");
    params.push(f.categoria);
  }
  if (f.marca) {
    where.push("p.marca_id = ?");
    params.push(f.marca);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM productos p LEFT JOIN marcas m ON m.id = p.marca_id ${whereSql}`)
      .get(...params) as { n: number }
  ).n;

  const pagina = Math.max(1, f.pagina ?? 1);
  const productos = db
    .prepare(`${selectBase(f.sucursal)} ${whereSql} ORDER BY p.nombre COLLATE NOCASE LIMIT ? OFFSET ?`)
    .all(...params, POR_PAGINA, (pagina - 1) * POR_PAGINA) as Producto[];

  return { productos, total };
}

export function obtenerProducto(id: number, sucursal: number | null): Producto | undefined {
  return db.prepare(`${selectBase(sucursal)} WHERE p.id = ?`).get(id) as Producto | undefined;
}

/** Las tallas y colores de una prenda (incluye las dadas de baja, para mostrarlas aparte). */
export type Variante = Pick<Producto, "id" | "codigo" | "talla" | "color" | "stock" | "stock_minimo" | "precio_venta" | "activo">;

export function variantesDeGrupo(grupoId: number, sucursal: number | null): Variante[] {
  return db
    .prepare(
      `SELECT p.id, p.codigo, p.talla, p.color, ${stockSql(sucursal)} AS stock, p.stock_minimo, p.precio_venta, p.activo
       FROM productos p WHERE p.grupo_id = ? ORDER BY p.id`,
    )
    .all(grupoId) as Variante[];
}

/** Versión ligera para los buscadores de Venta y Entrada. */
export type ProductoBusqueda = Pick<
  Producto,
  "id" | "codigo" | "codigo_barras" | "nombre" | "modelo" | "marca" | "unidad" | "precio_venta" | "precio_costo" | "stock" | "imagen"
> & {
  /** Con sucursales: dónde más hay stock, ej. «Centro: 3 · Norte: 1». */
  otras?: string | null;
  /** 1 = se lleva por lotes con fecha de vencimiento. */
  controla_vencimiento: number;
  /** Vencimiento más próximo de lo que se puede vender aquí (YYYY-MM-DD). */
  proximo_vence: string | null;
};

/** Columnas del buscador: stock de la sucursal y, si se pide, el de las otras sucursales. */
function columnasOperacion(sucursal: number | null, conOtras: boolean) {
  const otras =
    sucursal == null || !conOtras
      ? "NULL"
      : `(SELECT group_concat(s.nombre || ': ' || printf('%g', e.stock), ' · ')
          FROM existencias e JOIN sucursales s ON s.id = e.sucursal_id
          WHERE e.producto_id = p.id AND e.sucursal_id <> ${Math.trunc(sucursal)} AND e.stock > 0 AND s.activo = 1)`;
  const vence =
    sucursal == null
      ? "NULL"
      : `(SELECT MIN(l.vence_en) FROM lotes l WHERE l.producto_id = p.id AND l.sucursal_id = ${Math.trunc(sucursal)}
          AND l.stock > 0 AND l.vence_en >= date('now','localtime'))`;
  return `p.id, p.codigo, p.codigo_barras, p.nombre, p.modelo, m.nombre AS marca, p.unidad,
          p.precio_venta, p.precio_costo, ${stockSql(sucursal)} AS stock, p.imagen, ${otras} AS otras,
          p.controla_vencimiento, ${vence} AS proximo_vence`;
}

/** `otrasSucursales`: incluir el stock de las demás sucursales (solo con el módulo de sucursales). */
export function buscarParaOperacion(q: string, sucursal: number | null, otrasSucursales = false, limite = 15): ProductoBusqueda[] {
  const texto = q.trim();
  if (!texto) return [];
  const params: unknown[] = [];
  const cond = condicionBusqueda(texto, params);
  // Coincidencias exactas de código o código de barras van primero (útil con lector de códigos).
  return db
    .prepare(
      `SELECT ${columnasOperacion(sucursal, otrasSucursales)}
       FROM productos p LEFT JOIN marcas m ON m.id = p.marca_id
       WHERE p.activo = 1 AND (${cond})
       ORDER BY (p.codigo = ? COLLATE NOCASE OR p.codigo_barras = ?) DESC, p.nombre COLLATE NOCASE
       LIMIT ?`,
    )
    .all(...params, texto, texto, limite) as ProductoBusqueda[];
}

export function obtenerParaOperacion(id: number, sucursal: number | null): ProductoBusqueda | undefined {
  return db
    .prepare(
      `SELECT ${columnasOperacion(sucursal, false)}
       FROM productos p LEFT JOIN marcas m ON m.id = p.marca_id
       WHERE p.id = ? AND p.activo = 1`,
    )
    .get(id) as ProductoBusqueda | undefined;
}

/** Datos mínimos para imprimir etiquetas. */
export type ProductoEtiqueta = Pick<Producto, "id" | "codigo" | "codigo_barras" | "nombre" | "precio_venta" | "stock">;

export function productosParaEtiquetas(sucursal: number | null, ids?: number[]): ProductoEtiqueta[] {
  const sql = `SELECT p.id, p.codigo, p.codigo_barras, p.nombre, p.precio_venta, ${stockSql(sucursal)} AS stock
               FROM productos p WHERE p.activo = 1`;
  if (!ids) return db.prepare(`${sql} ORDER BY p.nombre COLLATE NOCASE`).all() as ProductoEtiqueta[];
  if (!ids.length) return [];
  return db.prepare(`${sql} AND p.id IN (${ids.map(() => "?").join(",")})`).all(...ids) as ProductoEtiqueta[];
}
