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
  // Con una base nueva, varios procesos a la vez (next build) pueden chocar al activar WAL o al crear el
  // esquema: en vez de fallar con «database is locked», se espera un momento y se reintenta.
  conReintentos(() => db.pragma("journal_mode = WAL"));
  db.pragma("foreign_keys = ON");

  // Varios procesos pueden abrir la base al mismo tiempo (por ejemplo, `next build` usa varios).
  // La creación y actualización del esquema va en una transacción IMMEDIATE: SQLite deja pasar
  // a un solo proceso a la vez y los demás esperan su turno. Cuando cada uno entra, vuelve a
  // revisar qué falta, así nunca se intenta agregar dos veces la misma columna.
  conReintentos(() => reconstruirTablas(db));
  conReintentos(() => db.transaction(() => prepararEsquema(db)).immediate());
  return db;
}

/** Repite `fn` si la base está ocupada por otro proceso (hasta 30 s), con esperas cortas al azar. */
function conReintentos<T>(fn: () => T): T {
  const limite = Date.now() + 30_000;
  for (;;) {
    try {
      return fn();
    } catch (e) {
      const ocupada = /SQLITE_BUSY|SQLITE_LOCKED/.test(String((e as { code?: string }).code)) || /database is locked/i.test(String(e));
      if (!ocupada || Date.now() > limite) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 + Math.floor(Math.random() * 200));
    }
  }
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

  // ---------- Sucursales ----------
  db.prepare("INSERT OR IGNORE INTO sucursales (id, nombre) VALUES (1, 'Principal')").run();
  const columnasDe = (tabla: string) => (db.prepare(`PRAGMA table_info(${tabla})`).all() as { name: string }[]).map((c) => c.name);
  // En qué sucursal se hizo cada operación (lo anterior queda en la Principal).
  for (const tabla of ["ventas", "entradas", "ajustes", "devoluciones", "cajas"]) {
    if (!columnasDe(tabla).includes("sucursal_id")) db.exec(`ALTER TABLE ${tabla} ADD COLUMN sucursal_id INTEGER NOT NULL DEFAULT 1`);
  }
  // Usuarios: la sucursal del vendedor (o la que abre por defecto un administrador; NULL = todas).
  if (!columnasDe("usuarios").includes("sucursal_id")) db.exec("ALTER TABLE usuarios ADD COLUMN sucursal_id INTEGER REFERENCES sucursales(id)");
  // Sesión: la sucursal en la que está trabajando ahora un administrador (NULL = todas).
  if (!columnasDe("sesiones").includes("sucursal_id")) db.exec("ALTER TABLE sesiones ADD COLUMN sucursal_id INTEGER");

  // Movimientos: se rehace la tabla para admitir el tipo 'traspaso' y guardar la sucursal
  // (SQLite no permite cambiar un CHECK). La definición nueva se toma de schema.sql.
  const sqlMov = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'movimientos'").get() as { sql: string }).sql;
  if (!sqlMov.includes("'traspaso'")) {
    const def = fs.readFileSync(SCHEMA_PATH, "utf8").match(/CREATE TABLE IF NOT EXISTS movimientos \(([\s\S]*?)\n\);/);
    if (!def) throw new Error("No se encontró la tabla movimientos en schema.sql");
    const viejas = ["id", "producto_id", "tipo", "cantidad", "stock_anterior", "stock_resultante", "venta_id", "entrada_id",
      "ajuste_id", "devolucion_id", "nota", "usuario", "creado_en"].join(", ");
    db.exec(`CREATE TABLE movimientos_nueva (${def[1]}\n);
      INSERT INTO movimientos_nueva (${viejas}, sucursal_id) SELECT ${viejas}, 1 FROM movimientos;
      DROP TABLE movimientos;
      ALTER TABLE movimientos_nueva RENAME TO movimientos;
      CREATE INDEX IF NOT EXISTS idx_movimientos_producto ON movimientos(producto_id);
      CREATE INDEX IF NOT EXISTS idx_movimientos_fecha ON movimientos(creado_en);
      CREATE INDEX IF NOT EXISTS idx_movimientos_venta ON movimientos(venta_id);`);
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_movimientos_sucursal ON movimientos(sucursal_id)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_ventas_sucursal ON ventas(sucursal_id)");

  // Una caja abierta por sucursal (antes era una para todo el negocio).
  db.exec("DROP INDEX IF EXISTS idx_una_caja_abierta");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_caja_abierta_sucursal ON cajas(sucursal_id) WHERE estado = 'abierta'");

  // Stock por sucursal: los productos que todavía no tienen fila (bases anteriores, o cargados por los
  // scripts de demostración) tienen todo su stock en la Principal.
  db.exec(`INSERT INTO existencias (producto_id, sucursal_id, stock)
    SELECT p.id, 1, p.stock FROM productos p
    WHERE NOT EXISTS (SELECT 1 FROM existencias e WHERE e.producto_id = p.id)`);

  // ---------- Lotes y vencimientos ----------
  if (!columnasDe("productos").includes("controla_vencimiento"))
    db.exec("ALTER TABLE productos ADD COLUMN controla_vencimiento INTEGER NOT NULL DEFAULT 0");
  const colsEntrada = columnasDe("entrada_detalle");
  if (!colsEntrada.includes("lote")) db.exec("ALTER TABLE entrada_detalle ADD COLUMN lote TEXT");
  if (!colsEntrada.includes("vence_en")) db.exec("ALTER TABLE entrada_detalle ADD COLUMN vence_en TEXT");
  conciliarLotes(db);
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

export type TipoMovimiento = "entrada" | "venta" | "ajuste" | "devolucion" | "traspaso";

/**
 * Para los productos que controlan vencimiento, la suma de sus lotes en cada sucursal debe ser igual
 * a su stock ahí. Lo que sobra (stock cargado antes de activar el control, o por scripts) queda en un
 * lote «sin fecha». Se llama al abrir la base y al activar el control en un producto.
 */
export function conciliarLotes(base: Database.Database, productoId?: number) {
  const filas = base
    .prepare(
      `SELECT e.producto_id, e.sucursal_id, e.stock,
              IFNULL((SELECT SUM(l.stock) FROM lotes l WHERE l.producto_id = e.producto_id AND l.sucursal_id = e.sucursal_id), 0) AS en_lotes
       FROM existencias e JOIN productos p ON p.id = e.producto_id
       WHERE p.controla_vencimiento = 1 ${productoId ? "AND p.id = ?" : ""}`,
    )
    .all(...(productoId ? [productoId] : [])) as { producto_id: number; sucursal_id: number; stock: number; en_lotes: number }[];
  for (const f of filas) {
    const falta = redondear(f.stock - f.en_lotes);
    if (falta <= 0) continue;
    const sinFecha = base
      .prepare("SELECT id FROM lotes WHERE producto_id = ? AND sucursal_id = ? AND codigo IS NULL AND vence_en IS NULL")
      .get(f.producto_id, f.sucursal_id) as { id: number } | undefined;
    if (sinFecha) base.prepare("UPDATE lotes SET stock = stock + ? WHERE id = ?").run(falta, sinFecha.id);
    else base.prepare("INSERT INTO lotes (producto_id, sucursal_id, stock) VALUES (?, ?, ?)").run(f.producto_id, f.sucursal_id, falta);
  }
}

/** Datos de lote al entrar mercadería: código del fabricante y fecha de vencimiento (YYYY-MM-DD). */
export type DatosLote = { codigo: string | null; vence: string | null };
export type ParteLote = { loteId: number; cantidad: number };

/** Hoy en formato YYYY-MM-DD (hora local). */
const HOY = "date('now','localtime')";

/** Lote con ese código y fecha (o el «sin fecha»), creándolo si no existe. */
export function loteParaEntrada(productoId: number, sucursalId: number, lote: DatosLote): number {
  const codigo = lote.codigo?.trim() || null;
  const vence = lote.vence && /^\d{4}-\d{2}-\d{2}$/.test(lote.vence) ? lote.vence : null;
  const existente = db
    .prepare(
      `SELECT id FROM lotes WHERE producto_id = ? AND sucursal_id = ? AND codigo IS ? COLLATE NOCASE AND vence_en IS ?`,
    )
    .get(productoId, sucursalId, codigo, vence) as { id: number } | undefined;
  if (existente) return existente.id;
  return Number(
    db.prepare("INSERT INTO lotes (producto_id, sucursal_id, codigo, vence_en) VALUES (?, ?, ?, ?)").run(productoId, sucursalId, codigo, vence)
      .lastInsertRowid,
  );
}

/**
 * Elige de qué lotes sale una cantidad. "venta": solo lotes sin vencer, primero el que vence antes
 * (los «sin fecha» al final). "baja": primero los vencidos y luego igual que venta (ajustes por conteo).
 */
function lotesParaSalida(productoId: number, sucursalId: number, cantidad: number, orden: "venta" | "baja", nombre: string): ParteLote[] {
  const lotes = db
    .prepare(
      `SELECT id, stock, vence_en, (vence_en IS NOT NULL AND vence_en < ${HOY}) AS vencido
       FROM lotes WHERE producto_id = ? AND sucursal_id = ? AND stock > 0
       ORDER BY ${orden === "baja" ? "vencido DESC," : ""} vence_en IS NULL, vence_en, id`,
    )
    .all(productoId, sucursalId) as { id: number; stock: number; vence_en: string | null; vencido: number }[];
  const usables = orden === "venta" ? lotes.filter((l) => !l.vencido) : lotes;
  const partes: ParteLote[] = [];
  let falta = cantidad;
  for (const l of usables) {
    if (falta <= 0) break;
    const toma = redondear(Math.min(l.stock, falta));
    partes.push({ loteId: l.id, cantidad: toma });
    falta = redondear(falta - toma);
  }
  if (falta > 0) {
    const vencidas = redondear(lotes.filter((l) => l.vencido).reduce((s, l) => s + l.stock, 0));
    throw new ErrorNegocio(
      vencidas > 0 && orden === "venta"
        ? `De "${nombre}" solo quedan ${redondear(cantidad - falta)} sin vencer (hay ${vencidas} vencidas, que no se pueden vender).`
        : `Stock insuficiente en los lotes de "${nombre}".`,
    );
  }
  return partes;
}

/**
 * Único punto del sistema que cambia el stock.
 * Cambia el stock del producto en una sucursal (tabla existencias) y el total (productos.stock),
 * y deja el movimiento en el historial. Debe llamarse dentro de una transacción (db.transaction).
 */
export function registrarMovimiento(params: {
  productoId: number;
  /** Sucursal donde cambia el stock (1 = Principal; sin el módulo de sucursales siempre es 1). */
  sucursalId: number;
  tipo: TipoMovimiento;
  cantidad: number; // positivo suma, negativo resta
  ventaId?: number | null;
  entradaId?: number | null;
  ajusteId?: number | null;
  devolucionId?: number | null;
  traspasoId?: number | null;
  nota?: string | null;
  /** Nombre de quien hizo la operación (queda en el historial). */
  usuario?: string | null;
  /**
   * Solo productos que controlan vencimiento:
   * - lote: a qué lote entra (al sumar). Sin él, va al lote «sin fecha».
   * - lotesExactos: lotes y cantidades exactas (devolver a los lotes de una venta, dar de baja un lote).
   * - ordenSalida: al restar, "venta" (solo sin vencer, el que vence antes primero) o "baja" (vencidos primero).
   */
  lote?: DatosLote | null;
  lotesExactos?: ParteLote[];
  ordenSalida?: "venta" | "baja";
}): { anterior: number; resultante: number; lotes: ParteLote[] } {
  const prod = db
    .prepare("SELECT id, nombre, stock, controla_vencimiento FROM productos WHERE id = ?")
    .get(params.productoId) as { id: number; nombre: string; stock: number; controla_vencimiento: number } | undefined;
  if (!prod) throw new ErrorNegocio(`El producto #${params.productoId} no existe.`);
  const suc = db.prepare("SELECT nombre FROM sucursales WHERE id = ?").get(params.sucursalId) as { nombre: string } | undefined;
  if (!suc) throw new ErrorNegocio(`La sucursal #${params.sucursalId} no existe.`);

  const fila = db
    .prepare("SELECT stock FROM existencias WHERE producto_id = ? AND sucursal_id = ?")
    .get(prod.id, params.sucursalId) as { stock: number } | undefined;
  const anterior = fila?.stock ?? 0;
  const resultante = redondear(anterior + params.cantidad);
  if (resultante < 0) {
    const donde = haySucursales() ? ` en ${suc.nombre}` : "";
    throw new ErrorNegocio(
      `Stock insuficiente para "${prod.nombre}"${donde}: hay ${anterior} y se intentan sacar ${Math.abs(params.cantidad)}.`,
    );
  }

  db.prepare(
    `INSERT INTO existencias (producto_id, sucursal_id, stock) VALUES (?, ?, ?)
     ON CONFLICT(producto_id, sucursal_id) DO UPDATE SET stock = excluded.stock`,
  ).run(prod.id, params.sucursalId, resultante);
  db.prepare(
    "UPDATE productos SET stock = ?, actualizado_en = datetime('now','localtime') WHERE id = ?",
  ).run(Math.max(0, redondear(prod.stock + params.cantidad)), prod.id);

  const mov = db.prepare(
    `INSERT INTO movimientos (producto_id, tipo, cantidad, stock_anterior, stock_resultante,
       venta_id, entrada_id, ajuste_id, devolucion_id, traspaso_id, nota, usuario, sucursal_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    params.traspasoId ?? null,
    params.nota ?? null,
    params.usuario ?? null,
    params.sucursalId,
  );
  const movimientoId = Number(mov.lastInsertRowid);

  // Lotes: de cuáles sale o a cuál entra la cantidad (solo productos con control de vencimiento).
  let lotes: ParteLote[] = [];
  if (prod.controla_vencimiento) {
    const cant = redondear(params.cantidad);
    if (params.lotesExactos?.length) {
      lotes = params.lotesExactos.map((l) => ({ loteId: l.loteId, cantidad: redondear(l.cantidad) }));
      const suma = redondear(lotes.reduce((s, l) => s + l.cantidad, 0));
      if (Math.abs(suma - Math.abs(cant)) > 0.0001) throw new ErrorNegocio("Las cantidades por lote no coinciden con el total.");
      if (cant < 0) lotes = lotes.map((l) => ({ ...l, cantidad: -l.cantidad }));
    } else if (cant > 0) {
      lotes = [{ loteId: loteParaEntrada(prod.id, params.sucursalId, params.lote ?? { codigo: null, vence: null }), cantidad: cant }];
    } else {
      lotes = lotesParaSalida(prod.id, params.sucursalId, -cant, params.ordenSalida ?? "venta", prod.nombre).map((l) => ({
        ...l,
        cantidad: -l.cantidad,
      }));
    }
    const upd = db.prepare("UPDATE lotes SET stock = ROUND(stock + ?, 3) WHERE id = ? AND producto_id = ? AND sucursal_id = ?");
    const insML = db.prepare("INSERT INTO movimiento_lotes (movimiento_id, lote_id, cantidad) VALUES (?, ?, ?)");
    for (const l of lotes) {
      const r = upd.run(l.cantidad, l.loteId, prod.id, params.sucursalId);
      if (r.changes === 0) throw new ErrorNegocio("El lote indicado no es de este producto o de esta sucursal.");
      insML.run(movimientoId, l.loteId, l.cantidad);
    }
  }
  return { anterior, resultante, lotes };
}

/** ¿Está activo el módulo de sucursales? (Configuración → Funciones según el tipo de negocio.) */
export function haySucursales(): boolean {
  const f = db.prepare("SELECT valor FROM configuracion WHERE clave = 'modulo_sucursales'").get() as { valor: string } | undefined;
  return f?.valor === "1";
}

/** ¿Está activo el módulo de lotes y vencimientos? */
export function hayLotes(): boolean {
  const f = db.prepare("SELECT valor FROM configuracion WHERE clave = 'modulo_lotes'").get() as { valor: string } | undefined;
  return f?.valor === "1";
}

/** Error con mensaje pensado para mostrarse al usuario. */
export class ErrorNegocio extends Error {}
