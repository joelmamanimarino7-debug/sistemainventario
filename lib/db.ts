import "server-only";
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = process.env.INVENTARIO_DB ?? path.join(DATA_DIR, "inventario.db");

/** Ruta del archivo de la base de datos (la usan los respaldos). */
export const RUTA_DB = DB_PATH;
const SCHEMA_PATH = path.join(process.cwd(), "lib", "schema.sql");

/** Carpeta de las fotos de productos: siempre junto a la base de datos, para respaldarlas juntas. */
export const DIR_IMAGENES = path.join(path.dirname(DB_PATH), "imagenes");

function abrir(): Database.Database {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  // timeout: si otro proceso tiene la base ocupada, esperar hasta 15 s en vez de fallar.
  const db = new Database(DB_PATH, { timeout: 15_000 });
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  // Varios procesos pueden abrir la base al mismo tiempo (por ejemplo, `next build` usa varios).
  // La creación y actualización del esquema va en una transacción IMMEDIATE: SQLite deja pasar
  // a un solo proceso a la vez y los demás esperan su turno. Cuando cada uno entra, vuelve a
  // revisar qué falta, así nunca se intenta agregar dos veces la misma columna.
  reconstruirTablas(db);
  db.transaction(() => prepararEsquema(db)).immediate();
  return db;
}

/**
 * Cambios que SQLite no permite con ALTER TABLE y obligan a rehacer una tabla. Hoy: que las ventas
 * acepten el método de pago 'credito' (la regla CHECK de la tabla ventas no lo incluía).
 * Se copia la tabla completa dentro de una transacción (todo o nada). Debe llamarse FUERA de otra
 * transacción, porque desactiva un momento las claves foráneas (SQLite no deja hacerlo dentro de una).
 * También se usa al restaurar un respaldo antiguo.
 */
export function reconstruirTablas(db: Database.Database) {
  const sqlVentas = () =>
    (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ventas'").get() as { sql: string } | undefined)?.sql;
  const falta = () => {
    const sql = sqlVentas();
    return !!sql && !sql.includes("'credito'");
  };
  if (!falta()) return;

  const fkAntes = db.pragma("foreign_keys", { simple: true });
  db.pragma("foreign_keys = OFF");
  try {
    db.transaction(() => {
      if (!falta()) return; // otro proceso ya lo hizo mientras esperábamos
      const sql = sqlVentas()!;
      const indices = (
        db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'ventas' AND sql IS NOT NULL").all() as {
          sql: string;
        }[]
      ).map((i) => i.sql);
      const nueva = sql
        .replace(/^CREATE TABLE\s+(IF NOT EXISTS\s+)?["`]?ventas["`]?/i, "CREATE TABLE ventas_nueva")
        .replace("'otro')", "'otro', 'credito')");
      if (!nueva.startsWith("CREATE TABLE ventas_nueva") || !nueva.includes("'credito'"))
        throw new Error("No se pudo preparar la tabla de ventas para las ventas a crédito.");
      db.exec(nueva);
      db.exec("INSERT INTO ventas_nueva SELECT * FROM ventas");
      db.exec("DROP TABLE ventas");
      db.exec("ALTER TABLE ventas_nueva RENAME TO ventas");
      for (const i of indices) db.exec(i);
      const rotas = db.pragma("foreign_key_check") as unknown[];
      if (rotas.length) throw new Error("La actualización de la tabla de ventas dejó referencias rotas; no se aplicó.");
    }).immediate();
  } finally {
    db.pragma(`foreign_keys = ${fkAntes ? "ON" : "OFF"}`);
  }
}

/**
 * Crea las tablas que falten y actualiza bases de versiones anteriores.
 * También se usa al restaurar un respaldo, para llevarlo a la versión actual antes de copiarlo.
 */
export function prepararEsquema(db: Database.Database) {
  db.exec(fs.readFileSync(SCHEMA_PATH, "utf8"));
  // Ajuste de datos: la unidad "pieza" pasó a llamarse "unidad".
  db.prepare("UPDATE productos SET unidad = 'unidad' WHERE unidad = 'pieza'").run();
  migrar(db);
}

/** Agrega a bases creadas en la fase 1 las columnas nuevas (CREATE TABLE IF NOT EXISTS no las agrega). */
function migrar(db: Database.Database) {
  const columnas = (db.prepare("PRAGMA table_info(movimientos)").all() as { name: string }[]).map((c) => c.name);
  if (!columnas.includes("ajuste_id")) db.exec("ALTER TABLE movimientos ADD COLUMN ajuste_id INTEGER REFERENCES ajustes(id)");
  if (!columnas.includes("devolucion_id"))
    db.exec("ALTER TABLE movimientos ADD COLUMN devolucion_id INTEGER REFERENCES devoluciones(id)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_movimientos_venta ON movimientos(venta_id)");

  // Fase 3: quién registró cada operación.
  for (const tabla of ["ventas", "entradas", "ajustes", "devoluciones"]) {
    const cols = (db.prepare(`PRAGMA table_info(${tabla})`).all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes("usuario_id")) db.exec(`ALTER TABLE ${tabla} ADD COLUMN usuario_id INTEGER REFERENCES usuarios(id)`);
  }

  // Caja: en qué turno de caja se cobró cada venta y se pagó cada devolución.
  for (const tabla of ["ventas", "devoluciones"]) {
    const cols = (db.prepare(`PRAGMA table_info(${tabla})`).all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes("caja_id")) db.exec(`ALTER TABLE ${tabla} ADD COLUMN caja_id INTEGER REFERENCES cajas(id)`);
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_ventas_caja ON ventas(caja_id)");

  // Módulo de tallas y colores.
  const colsProductos = (db.prepare("PRAGMA table_info(productos)").all() as { name: string }[]).map((c) => c.name);
  if (!colsProductos.includes("talla")) db.exec("ALTER TABLE productos ADD COLUMN talla TEXT");
  if (!colsProductos.includes("grupo_id"))
    db.exec("ALTER TABLE productos ADD COLUMN grupo_id INTEGER REFERENCES grupos_variantes(id)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_productos_grupo ON productos(grupo_id)");

  // Clientes, crédito y cotizaciones.
  const colsVentas = (db.prepare("PRAGMA table_info(ventas)").all() as { name: string }[]).map((c) => c.name);
  if (!colsVentas.includes("cliente_id")) db.exec("ALTER TABLE ventas ADD COLUMN cliente_id INTEGER REFERENCES clientes(id)");
  if (!colsVentas.includes("vence_en")) db.exec("ALTER TABLE ventas ADD COLUMN vence_en TEXT"); // ventas a crédito
  if (!colsVentas.includes("cotizacion_id"))
    db.exec("ALTER TABLE ventas ADD COLUMN cotizacion_id INTEGER REFERENCES cotizaciones(id)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_ventas_cliente ON ventas(cliente_id)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_devoluciones_caja ON devoluciones(caja_id)");
}

// En desarrollo Next recarga módulos; guardamos la conexión en globalThis
// para no abrir una nueva en cada recarga.
const g = globalThis as unknown as { __inventarioDb?: Database.Database };
export const db = g.__inventarioDb ?? (g.__inventarioDb = abrir());

/** Redondea cantidades a 3 decimales para evitar basura de punto flotante (ej. 0.1 + 0.2). */
export function redondear(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export type TipoMovimiento = "entrada" | "venta" | "ajuste" | "devolucion";

/**
 * Único punto del sistema que cambia el stock.
 * Debe llamarse dentro de una transacción (db.transaction).
 */
export function registrarMovimiento(params: {
  productoId: number;
  tipo: TipoMovimiento;
  cantidad: number; // positivo suma, negativo resta
  ventaId?: number | null;
  entradaId?: number | null;
  ajusteId?: number | null;
  devolucionId?: number | null;
  nota?: string | null;
  /** Nombre de quien hizo la operación (queda en el historial). */
  usuario?: string | null;
}) {
  const prod = db
    .prepare("SELECT id, nombre, stock FROM productos WHERE id = ?")
    .get(params.productoId) as { id: number; nombre: string; stock: number } | undefined;
  if (!prod) throw new ErrorNegocio(`El producto #${params.productoId} no existe.`);

  const anterior = prod.stock;
  const resultante = redondear(anterior + params.cantidad);
  if (resultante < 0) {
    throw new ErrorNegocio(
      `Stock insuficiente para "${prod.nombre}": hay ${anterior} y se intentan sacar ${Math.abs(params.cantidad)}.`,
    );
  }

  db.prepare(
    "UPDATE productos SET stock = ?, actualizado_en = datetime('now','localtime') WHERE id = ?",
  ).run(resultante, prod.id);

  db.prepare(
    `INSERT INTO movimientos (producto_id, tipo, cantidad, stock_anterior, stock_resultante,
       venta_id, entrada_id, ajuste_id, devolucion_id, nota, usuario)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    prod.id,
    params.tipo,
    redondear(params.cantidad),
    anterior,
    resultante,
    params.ventaId ?? null,
    params.entradaId ?? null,
    params.ajusteId ?? null,
    params.devolucionId ?? null,
    params.nota ?? null,
    params.usuario ?? null,
  );
  return { anterior, resultante };
}

/** Error con mensaje pensado para mostrarse al usuario. */
export class ErrorNegocio extends Error {}
