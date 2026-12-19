import "server-only";
import { db, hayLotes, loteParaEntrada, type ParteLote } from "./db";

// Lotes y vencimientos (farmacia). La lógica que mueve los lotes está en registrarMovimiento (lib/db.ts);
// aquí están las consultas para las pantallas y para devolver mercadería a sus lotes.

export { hayLotes };

/** Días antes del vencimiento en que un lote ya se considera «por vencer». */
export const DIAS_AVISO = 90;

export type Lote = {
  id: number;
  producto_id: number;
  sucursal_id: number;
  sucursal: string;
  codigo: string | null;
  vence_en: string | null;
  stock: number;
  /** Días que faltan para vencer (negativo = vencido); null si no tiene fecha. */
  dias: number | null;
};

const DIAS = "CAST(julianday(l.vence_en) - julianday(date('now','localtime')) AS INTEGER)";

/** Lotes con stock de un producto, en una sucursal o en todas (null). Primero el que vence antes. */
export function lotesDeProducto(productoId: number, sucursal: number | null): Lote[] {
  return db
    .prepare(
      `SELECT l.id, l.producto_id, l.sucursal_id, s.nombre AS sucursal, l.codigo, l.vence_en, l.stock,
              CASE WHEN l.vence_en IS NULL THEN NULL ELSE ${DIAS} END AS dias
       FROM lotes l JOIN sucursales s ON s.id = l.sucursal_id
       WHERE l.producto_id = ? AND l.stock > 0 ${sucursal == null ? "" : `AND l.sucursal_id = ${Math.trunc(sucursal)}`}
       ORDER BY l.vence_en IS NULL, l.vence_en, l.id`,
    )
    .all(productoId) as Lote[];
}

export type FilaVencimiento = Lote & {
  producto: string;
  codigo_producto: string;
  unidad: string;
  imagen: string | null;
  precio_costo: number;
};

export type FiltroVencimiento = "vencidos" | "30" | "60" | "90" | "todos";

/** Lotes con stock ordenados por fecha de vencimiento, para la pantalla «Vencimientos». */
export function listarVencimientos(f: { sucursal: number | null; filtro: FiltroVencimiento }): FilaVencimiento[] {
  const w = ["l.stock > 0", "p.activo = 1", "p.controla_vencimiento = 1"];
  if (f.sucursal != null) w.push(`l.sucursal_id = ${Math.trunc(f.sucursal)}`);
  if (f.filtro === "vencidos") w.push("l.vence_en < date('now','localtime')");
  else if (f.filtro !== "todos") w.push(`l.vence_en <= date('now','localtime','+${Number(f.filtro)} days')`);
  return db
    .prepare(
      `SELECT l.id, l.producto_id, l.sucursal_id, s.nombre AS sucursal, l.codigo, l.vence_en, l.stock,
              CASE WHEN l.vence_en IS NULL THEN NULL ELSE ${DIAS} END AS dias,
              p.nombre AS producto, p.codigo AS codigo_producto, p.unidad, p.imagen, p.precio_costo
       FROM lotes l JOIN productos p ON p.id = l.producto_id JOIN sucursales s ON s.id = l.sucursal_id
       WHERE ${w.join(" AND ")}
       ORDER BY l.vence_en IS NULL, l.vence_en, p.nombre`,
    )
    .all() as FilaVencimiento[];
}

/** Resumen para el aviso de Inicio: lotes vencidos y por vencer (con stock). */
export function resumenVencimientos(sucursal: number | null) {
  const donde = sucursal == null ? "" : ` AND l.sucursal_id = ${Math.trunc(sucursal)}`;
  return db
    .prepare(
      `SELECT
         SUM(CASE WHEN l.vence_en < date('now','localtime') THEN 1 ELSE 0 END) AS vencidos,
         SUM(CASE WHEN l.vence_en >= date('now','localtime') AND l.vence_en <= date('now','localtime','+${DIAS_AVISO} days') THEN 1 ELSE 0 END) AS por_vencer,
         IFNULL(SUM(CASE WHEN l.vence_en < date('now','localtime') THEN ROUND(l.stock * p.precio_costo) END), 0) AS valor_vencido
       FROM lotes l JOIN productos p ON p.id = l.producto_id
       WHERE l.stock > 0 AND p.activo = 1 AND p.controla_vencimiento = 1${donde}`,
    )
    .get() as { vencidos: number | null; por_vencer: number | null; valor_vencido: number };
}

/** Fecha de vencimiento más próxima (sin vencer) de un producto en una sucursal, para mostrarla al vender. */
export function proximoVencimiento(productoId: number, sucursal: number): string | null {
  const f = db
    .prepare(
      `SELECT MIN(vence_en) AS v FROM lotes
       WHERE producto_id = ? AND sucursal_id = ? AND stock > 0 AND vence_en >= date('now','localtime')`,
    )
    .get(productoId, sucursal) as { v: string | null };
  return f.v;
}

/**
 * Lotes de los que salió un producto en una venta, menos lo que ya se devolvió a ellos.
 * Sirve para devolver la mercadería al mismo lote (o a uno con el mismo código y fecha en otra sucursal).
 */
export function lotesDevolvibles(ventaId: number, productoId: number): { loteId: number; codigo: string | null; vence: string | null; sucursalId: number; cantidad: number }[] {
  const filas = db
    .prepare(
      `SELECT ml.lote_id AS loteId, l.codigo, l.vence_en AS vence, l.sucursal_id AS sucursalId, -SUM(ml.cantidad) AS salio
       FROM movimientos m JOIN movimiento_lotes ml ON ml.movimiento_id = m.id JOIN lotes l ON l.id = ml.lote_id
       WHERE m.venta_id = ? AND m.producto_id = ? AND m.tipo = 'venta'
       GROUP BY ml.lote_id ORDER BY l.vence_en DESC`,
    )
    .all(ventaId, productoId) as { loteId: number; codigo: string | null; vence: string | null; sucursalId: number; salio: number }[];
  // Lo ya devuelto a cada lote (por código y fecha, porque pudo volver a otra sucursal).
  const devuelto = db
    .prepare(
      `SELECT l.codigo, l.vence_en AS vence, SUM(ml.cantidad) AS cant
       FROM movimientos m JOIN movimiento_lotes ml ON ml.movimiento_id = m.id JOIN lotes l ON l.id = ml.lote_id
       WHERE m.venta_id = ? AND m.producto_id = ? AND m.tipo = 'devolucion'
       GROUP BY l.codigo, l.vence_en`,
    )
    .all(ventaId, productoId) as { codigo: string | null; vence: string | null; cant: number }[];
  const ya = new Map(devuelto.map((d) => [`${d.codigo ?? ""}|${d.vence ?? ""}`, d.cant]));
  return filas
    .map((f) => {
      const k = `${f.codigo ?? ""}|${f.vence ?? ""}`;
      const resta = Math.min(f.salio, Math.max(0, f.salio - (ya.get(k) ?? 0)));
      ya.set(k, Math.max(0, (ya.get(k) ?? 0) - f.salio));
      return { loteId: f.loteId, codigo: f.codigo, vence: f.vence, sucursalId: f.sucursalId, cantidad: Math.round(resta * 1000) / 1000 };
    })
    .filter((f) => f.cantidad > 0);
}

/** Lotes por los que pasó un movimiento (para anular una venta o un traspaso tal como salió). */
export function lotesDeMovimientos(filtro: { ventaId?: number; traspasoId?: number }, productoId: number, tipo: string): ParteLote[] {
  const [col, val] = filtro.ventaId != null ? ["m.venta_id", filtro.ventaId] : ["m.traspaso_id", filtro.traspasoId];
  return (
    db
      .prepare(
        `SELECT ml.lote_id AS loteId, -SUM(ml.cantidad) AS cantidad
         FROM movimientos m JOIN movimiento_lotes ml ON ml.movimiento_id = m.id
         WHERE ${col} = ? AND m.producto_id = ? AND m.tipo = ? AND m.cantidad < 0
         GROUP BY ml.lote_id`,
      )
      .all(val, productoId, tipo) as ParteLote[]
  ).filter((l) => l.cantidad > 0);
}

const controla = (productoId: number) =>
  !!(db.prepare("SELECT controla_vencimiento AS c FROM productos WHERE id = ?").get(productoId) as { c: number } | undefined)?.c;

/**
 * Lotes a los que vuelve lo devuelto de una venta: los mismos de los que salió (en otra sucursal, uno con
 * el mismo código y fecha). Lo que no se encuentre (ventas de antes de llevar lotes) va al lote «sin fecha».
 * undefined si el producto no controla vencimiento.
 */
export function lotesParaDevolver(ventaId: number, productoId: number, sucursalId: number, cantidad: number): ParteLote[] | undefined {
  if (!controla(productoId)) return undefined;
  const partes: ParteLote[] = [];
  let falta = cantidad;
  for (const l of lotesDevolvibles(ventaId, productoId)) {
    if (falta <= 0) break;
    const toma = Math.round(Math.min(l.cantidad, falta) * 1000) / 1000;
    const destino = l.sucursalId === sucursalId ? l.loteId : loteParaEntrada(productoId, sucursalId, { codigo: l.codigo, vence: l.vence });
    partes.push({ loteId: destino, cantidad: toma });
    falta = Math.round((falta - toma) * 1000) / 1000;
  }
  if (falta > 0) partes.push({ loteId: loteParaEntrada(productoId, sucursalId, { codigo: null, vence: null }), cantidad: falta });
  return juntar(partes);
}

/**
 * Al recibir un traspaso: lo que llegó entra a lotes del destino con el mismo código y fecha que los que
 * salieron del origen (primero los que vencen antes; si llegó menos, el faltante es de los últimos).
 */
export function lotesParaRecibir(traspasoId: number, productoId: number, destinoId: number, recibido: number): ParteLote[] | undefined {
  if (!controla(productoId) || recibido <= 0) return undefined;
  const salieron = lotesDeMovimientos({ traspasoId }, productoId, "traspaso");
  const datos = new Map(
    (salieron.length
      ? (db
          .prepare(`SELECT id, codigo, vence_en FROM lotes WHERE id IN (${salieron.map(() => "?").join(",")})`)
          .all(...salieron.map((s) => s.loteId)) as { id: number; codigo: string | null; vence_en: string | null }[])
      : []
    ).map((l) => [l.id, l]),
  );
  salieron.sort((a, b) => (datos.get(a.loteId)?.vence_en ?? "9999").localeCompare(datos.get(b.loteId)?.vence_en ?? "9999"));
  const partes: ParteLote[] = [];
  let falta = recibido;
  for (const s of salieron) {
    if (falta <= 0) break;
    const toma = Math.round(Math.min(s.cantidad, falta) * 1000) / 1000;
    const d = datos.get(s.loteId);
    partes.push({ loteId: loteParaEntrada(productoId, destinoId, { codigo: d?.codigo ?? null, vence: d?.vence_en ?? null }), cantidad: toma });
    falta = Math.round((falta - toma) * 1000) / 1000;
  }
  if (falta > 0) partes.push({ loteId: loteParaEntrada(productoId, destinoId, { codigo: null, vence: null }), cantidad: falta });
  return juntar(partes);
}

/** Lotes exactos de los que salió un producto en una venta o un traspaso (para anularlos). */
export function lotesParaAnular(filtro: { ventaId?: number; traspasoId?: number }, productoId: number, tipo: string, cantidad: number) {
  if (!controla(productoId)) return undefined;
  const partes = lotesDeMovimientos(filtro, productoId, tipo);
  const suma = Math.round(partes.reduce((s, p) => s + p.cantidad, 0) * 1000) / 1000;
  // Si no coincide (operación de antes de llevar lotes), que vaya al lote «sin fecha».
  return Math.abs(suma - cantidad) < 0.0001 ? partes : undefined;
}

/** Une partes que van al mismo lote. */
function juntar(partes: ParteLote[]): ParteLote[] {
  const m = new Map<number, number>();
  for (const p of partes) m.set(p.loteId, Math.round(((m.get(p.loteId) ?? 0) + p.cantidad) * 1000) / 1000);
  return [...m.entries()].map(([loteId, cantidad]) => ({ loteId, cantidad }));
}
