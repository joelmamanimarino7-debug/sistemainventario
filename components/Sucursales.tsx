import { elegirSucursal } from "@/app/actions/sucursales";
import type { Sucursal } from "@/lib/sucursales";
import { Tarjeta } from "./ui";

/**
 * Para pantallas de operación (vender, caja, entradas…) cuando el administrador está viendo «Todas»:
 * pide elegir una sucursal y vuelve a la misma pantalla.
 */
export function ElegirSucursal({
  sucursales,
  accion,
  volver,
}: {
  sucursales: Sucursal[];
  /** Ej. "vender", "abrir la caja". */
  accion: string;
  volver: string;
}) {
  return (
    <Tarjeta titulo={`¿En qué sucursal vas a ${accion}?`} className="max-w-xl">
      <div className="p-4">
        <p className="mb-4 text-sm text-gris-600">
          Estás viendo todas las sucursales. Para {accion}, elige una. Puedes cambiarla cuando quieras desde el menú.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {sucursales.map((s) => (
            <form key={s.id} action={elegirSucursal}>
              <input type="hidden" name="sucursal" value={s.id} />
              <input type="hidden" name="volver" value={volver} />
              <button className="w-full rounded-xl border border-gris-200 bg-papel px-4 py-3 text-left text-sm hover:border-acento-500 hover:bg-acento-50/40">
                <span className="block font-medium text-gris-900">⌂ {s.nombre}</span>
                {s.direccion && <span className="block text-xs text-gris-500">{s.direccion}</span>}
              </button>
            </form>
          ))}
        </div>
      </div>
    </Tarjeta>
  );
}
