"use client";

import Link from "next/link";
import { guardarSucursal } from "@/app/actions/sucursales";
import { btnPrimario, btnSecundario, inputCls } from "./estilos";
import { Aviso, Campo, Tarjeta } from "./ui";
import { useFormAccion } from "./useFormAccion";

export function FormSucursal({
  sucursal,
}: {
  sucursal?: { id: number; nombre: string; direccion: string | null; telefono: string | null; activo: number };
}) {
  const { estado, onSubmit, pendiente } = useFormAccion(guardarSucursal);
  const c = estado.campos ?? {};
  const s = sucursal;
  return (
    <form onSubmit={onSubmit}>
      {s && <input type="hidden" name="id" value={s.id} />}
      <Tarjeta>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Campo label="Nombre" htmlFor="nombre" error={c.nombre} requerido ayuda="Ej.: Centro, Zona Sur, Mall." className="sm:col-span-2">
            <input id="nombre" name="nombre" defaultValue={s?.nombre} required maxLength={60} autoFocus={!s} className={inputCls} />
          </Campo>
          <Campo label="Dirección" htmlFor="direccion" className="sm:col-span-2" ayuda="Sale en la nota de venta de esta sucursal.">
            <input id="direccion" name="direccion" defaultValue={s?.direccion ?? ""} maxLength={120} className={inputCls} />
          </Campo>
          <Campo label="Teléfono / WhatsApp" htmlFor="telefono">
            <input id="telefono" name="telefono" defaultValue={s?.telefono ?? ""} maxLength={60} className={inputCls} />
          </Campo>
          {s && s.id !== 1 && (
            <Campo label="Estado" htmlFor="activo" ayuda="Solo se puede desactivar sin mercadería, sin caja abierta y sin vendedores.">
              <select id="activo" name="activo" defaultValue={s.activo ? "1" : "0"} className={inputCls}>
                <option value="1">Activa</option>
                <option value="0">Desactivada</option>
              </select>
            </Campo>
          )}
          {s?.id === 1 && <input type="hidden" name="activo" value="1" />}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gris-100 px-5 py-3">
          {estado.error && (
            <div className="mr-auto">
              <Aviso tipo="error">{estado.error}</Aviso>
            </div>
          )}
          <Link href="/sucursales" className={btnSecundario}>
            Cancelar
          </Link>
          <button type="submit" disabled={pendiente} className={btnPrimario}>
            {pendiente ? "Guardando…" : s ? "Guardar cambios" : "Crear sucursal"}
          </button>
        </div>
      </Tarjeta>
    </form>
  );
}
