import "server-only";
import { db } from "./db";
import { hoyLocal } from "./creditos";

// Cotizaciones (proformas): no mueven stock. Vencen a los `validez_dias` de creadas.
// Estados guardados: pendiente, vendida (se convirtió en venta) o anulada. "Vencida" se calcula.

export type EstadoCotizacion = "pendiente" | "vencida" | "vendida" | "anulada";

export type Cotizacion = {
  id: number;
  cliente_id: number | null;
  cliente_nombre: string | null;
  validez_dias: number;
  subtotal: number;
  descuento: number;
  total: number;
  nota: string | null;
  estado: "pendiente" | "vendida" | "anulada";
  venta_id: number | null;
  creado_en: string;
  // calculados
  cliente: string | null; // nombre a mostrar (registrado o escrito a mano)
  documento: string | null;
  telefono: string | null;
  direccion: string | null;
  usuario: string | null;
  valida_hasta: string; // 'YYYY-MM-DD'
  estado_actual: EstadoCotizacion;
  renglones: number;
};

export type CotizacionDetalle = {
  id: number;
  producto_id: number;
  producto: string;
  codigo: string;
  unidad: string;
  imagen: string | null;
  stock: number;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
};

const SELECT = `
  SELECT k.*,
    COALESCE(c.nombre, k.cliente_nombre) AS cliente, c.documento, c.telefono, c.direccion,
    u.nombre AS usuario,
    date(k.creado_en, '+' || k.validez_dias || ' days') AS valida_hasta,
    (SELECT COUNT(*) FROM cotizacion_detalle d WHERE d.cotizacion_id = k.id) AS renglones
  FROM cotizaciones k
  LEFT JOIN clientes c ON c.id = k.cliente_id
  LEFT JOIN usuarios u ON u.id = k.usuario_id
`;

function conEstado(k: Omit<Cotizacion, "estado_actual">): Cotizacion {
  const estado_actual: EstadoCotizacion = k.estado === "pendiente" && k.valida_hasta < hoyLocal() ? "vencida" : k.estado;
  return { ...k, estado_actual };
}

export type FiltroCotizaciones = "todas" | "pendientes" | "vendidas" | "anuladas";

export function listarCotizaciones(filtro: FiltroCotizaciones = "todas", q?: string, limite = 100): Cotizacion[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filtro === "pendientes") where.push("k.estado = 'pendiente'");
  if (filtro === "vendidas") where.push("k.estado = 'vendida'");
  if (filtro === "anuladas") where.push("k.estado = 'anulada'");
  if (q?.trim()) {
    where.push("(COALESCE(c.nombre, k.cliente_nombre, '') LIKE ? OR IFNULL(c.documento,'') LIKE ? OR CAST(k.id AS TEXT) = ?)");
    params.push(`%${q.trim()}%`, `%${q.trim()}%`, q.trim().replace(/^#/, ""));
  }
  const filas = db
    .prepare(`${SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY k.id DESC LIMIT ?`)
    .all(...params, limite) as Omit<Cotizacion, "estado_actual">[];
  return filas.map(conEstado);
}

export function obtenerCotizacion(id: number): { cotizacion: Cotizacion; detalle: CotizacionDetalle[] } | undefined {
  const k = db.prepare(`${SELECT} WHERE k.id = ?`).get(id) as Omit<Cotizacion, "estado_actual"> | undefined;
  if (!k) return undefined;
  const detalle = db
    .prepare(
      `SELECT d.id, d.producto_id, p.nombre AS producto, p.codigo, p.unidad, p.imagen, p.stock,
              d.cantidad, d.precio_unitario, d.subtotal
       FROM cotizacion_detalle d JOIN productos p ON p.id = d.producto_id
       WHERE d.cotizacion_id = ? ORDER BY d.id`,
    )
    .all(id) as CotizacionDetalle[];
  return { cotizacion: conEstado(k), detalle };
}

export function contarPendientes(): number {
  return (db.prepare("SELECT COUNT(*) AS n FROM cotizaciones WHERE estado = 'pendiente' AND date(creado_en, '+' || validez_dias || ' days') >= date('now','localtime')").get() as { n: number }).n;
}
