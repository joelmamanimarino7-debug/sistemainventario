import "server-only";
import { db, ErrorNegocio, haySucursales } from "./db";

// Módulo de sucursales.
// - Sin el módulo, todo se hace en la sucursal 1 («Principal») y no se ve nada de esto.
// - Con el módulo, cada usuario trabaja en una sucursal: el vendedor en la suya (fija) y el
//   administrador en la que elija arriba en el menú, o en «Todas» para ver el total.

export { haySucursales };

export const PRINCIPAL = 1;

export type Sucursal = {
  id: number;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  activo: number;
};

export function listarSucursales(incluirInactivas = false): Sucursal[] {
  return db
    .prepare(
      `SELECT id, nombre, direccion, telefono, activo FROM sucursales
       ${incluirInactivas ? "" : "WHERE activo = 1"} ORDER BY id = 1 DESC, nombre COLLATE NOCASE`,
    )
    .all() as Sucursal[];
}

export function obtenerSucursal(id: number): Sucursal | undefined {
  return db.prepare("SELECT id, nombre, direccion, telefono, activo FROM sucursales WHERE id = ?").get(id) as Sucursal | undefined;
}

/** Sucursal activa con ese id, o undefined. */
export function sucursalActiva(id: number | null | undefined): Sucursal | undefined {
  if (id == null) return undefined;
  const s = obtenerSucursal(id);
  return s?.activo ? s : undefined;
}

/**
 * Expresión SQL del stock de un producto: el de una sucursal o, con `null`, el total de todas.
 * `alias` es el alias de la tabla productos en la consulta. El id se valida como entero.
 */
export function stockSql(sucursal: number | null, alias = "p"): string {
  if (sucursal == null) return `${alias}.stock`;
  return `IFNULL((SELECT e.stock FROM existencias e WHERE e.producto_id = ${alias}.id AND e.sucursal_id = ${Math.trunc(sucursal)}), 0)`;
}

/**
 * Sucursal en la que se hace una operación (vender, recibir mercadería, abrir caja…).
 * Si el administrador está viendo «Todas», no se puede operar: tiene que elegir una.
 */
export function sucursalParaOperar(u: { sucursalId: number | null }, accion: string): number {
  if (u.sucursalId == null) throw new ErrorNegocio(`Elige una sucursal arriba en el menú para ${accion}.`);
  return u.sucursalId;
}

/** Stock de un producto en cada sucursal activa (para la ficha del producto y el buscador). */
export function stockPorSucursal(productoId: number): { id: number; nombre: string; stock: number }[] {
  return db
    .prepare(
      `SELECT s.id, s.nombre, IFNULL(e.stock, 0) AS stock
       FROM sucursales s LEFT JOIN existencias e ON e.sucursal_id = s.id AND e.producto_id = ?
       WHERE s.activo = 1 ORDER BY s.id = 1 DESC, s.nombre COLLATE NOCASE`,
    )
    .all(productoId) as { id: number; nombre: string; stock: number }[];
}

/** Filtro SQL por sucursal para tablas con columna sucursal_id (ventas, entradas, cajas…). */
export function filtroSucursal(sucursal: number | null, columna: string): string {
  return sucursal == null ? "1 = 1" : `${columna} = ${Math.trunc(sucursal)}`;
}

/** Nombre para mostrar de la sucursal en la que se trabaja; null si el módulo está apagado. */
export function etiquetaSucursal(sucursalId: number | null): string | null {
  if (!haySucursales()) return null;
  if (sucursalId == null) return "Todas las sucursales";
  return obtenerSucursal(sucursalId)?.nombre ?? null;
}
