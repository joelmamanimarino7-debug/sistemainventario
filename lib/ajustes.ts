import "server-only";
import { db, ErrorNegocio, redondear, registrarMovimiento } from "./db";

export type RenglonAjuste = {
  productoId: number;
  /** "conteo": `valor` es el stock real contado. "diferencia": `valor` se suma (o resta, si es negativo). */
  modo: "conteo" | "diferencia";
  valor: number;
  /** Medicamentos: dar de baja de un lote en particular (modo "diferencia", valor negativo). */
  loteId?: number;
};

/**
 * Crea un ajuste de inventario con sus movimientos. Debe llamarse dentro de db.transaction().
 * Los renglones sin diferencia se ignoran. Devuelve el id del ajuste, o null si no hubo nada que ajustar.
 */
export function crearAjuste(datos: {
  motivo: string;
  nota: string | null;
  renglones: RenglonAjuste[];
  usuario: { id: number; nombre: string };
  /** Sucursal cuyo stock se ajusta. */
  sucursalId: number;
}): number | null {
  const lineas: { productoId: number; anterior: number; nuevo: number; costo: number; loteId?: number }[] = [];
  const vistos = new Set<number>();
  for (const r of datos.renglones) {
    if (!Number.isFinite(r.valor)) throw new ErrorNegocio("Hay una cantidad no válida.");
    if (vistos.has(r.productoId)) throw new ErrorNegocio("Un producto aparece dos veces en el ajuste.");
    vistos.add(r.productoId);
    const p = db
      .prepare(
        `SELECT p.nombre, IFNULL(e.stock, 0) AS stock, p.precio_costo
         FROM productos p LEFT JOIN existencias e ON e.producto_id = p.id AND e.sucursal_id = ?
         WHERE p.id = ?`,
      )
      .get(datos.sucursalId, r.productoId) as { nombre: string; stock: number; precio_costo: number } | undefined;
    if (!p) throw new ErrorNegocio(`El producto #${r.productoId} no existe.`);
    const nuevo = redondear(r.modo === "conteo" ? r.valor : p.stock + r.valor);
    if (nuevo < 0) throw new ErrorNegocio(`"${p.nombre}" quedaría con stock negativo (${nuevo}).`);
    if (r.loteId != null) {
      if (r.modo !== "diferencia" || r.valor >= 0) throw new ErrorNegocio("Un lote solo se puede dar de baja (cantidad negativa).");
      const lote = db
        .prepare("SELECT stock FROM lotes WHERE id = ? AND producto_id = ? AND sucursal_id = ?")
        .get(r.loteId, r.productoId, datos.sucursalId) as { stock: number } | undefined;
      if (!lote) throw new ErrorNegocio(`El lote no es de "${p.nombre}" en esta sucursal.`);
      if (-r.valor > lote.stock) throw new ErrorNegocio(`En ese lote de "${p.nombre}" solo hay ${lote.stock}.`);
    }
    if (nuevo !== p.stock) lineas.push({ productoId: r.productoId, anterior: p.stock, nuevo, costo: p.precio_costo, loteId: r.loteId });
  }
  if (lineas.length === 0) return null;

  const a = db
    .prepare("INSERT INTO ajustes (motivo, nota, usuario_id, sucursal_id) VALUES (?, ?, ?, ?)")
    .run(datos.motivo, datos.nota?.trim() || null, datos.usuario.id, datos.sucursalId);
  const ajusteId = Number(a.lastInsertRowid);
  const ins = db.prepare(
    `INSERT INTO ajuste_detalle (ajuste_id, producto_id, stock_anterior, stock_nuevo, diferencia, costo_unitario)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const l of lineas) {
    const diferencia = redondear(l.nuevo - l.anterior);
    ins.run(ajusteId, l.productoId, l.anterior, l.nuevo, diferencia, l.costo);
    registrarMovimiento({
      productoId: l.productoId,
      sucursalId: datos.sucursalId,
      tipo: "ajuste",
      cantidad: diferencia,
      // Faltantes por conteo salen primero de lo vencido; una baja de lote, de ese lote.
      ordenSalida: "baja",
      lotesExactos: l.loteId != null ? [{ loteId: l.loteId, cantidad: -diferencia }] : undefined,
      ajusteId,
      nota: datos.motivo,
      usuario: datos.usuario.nombre,
    });
  }
  return ajusteId;
}
