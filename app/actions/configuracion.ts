"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { type EstadoForm } from "@/lib/forms";
import { guardarModulos, guardarNegocio, obtenerModulos } from "@/lib/negocio";

export async function guardarConfiguracion(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const v = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
  const nombre = v("nombre", 60);
  if (!nombre) return { error: "El nombre del negocio es obligatorio.", campos: { nombre: "Obligatorio." } };

  const sucursales = fd.get("modulo_sucursales") === "1";
  // Sin el módulo todo se ve como una sola sucursal (la Principal): no se apaga si otras tienen mercadería.
  if (!sucursales && obtenerModulos().sucursales) {
    const otras = db.prepare("SELECT IFNULL(SUM(stock),0) AS s FROM existencias WHERE sucursal_id <> 1").get() as { s: number };
    const enCamino = db.prepare("SELECT COUNT(*) AS n FROM traspasos WHERE estado = 'en_camino'").get() as { n: number };
    if (otras.s > 0 || enCamino.n > 0)
      return {
        error:
          "No se puede apagar «Sucursales» mientras otras sucursales tengan mercadería o haya traspasos en camino: pasa todo a la sucursal Principal primero.",
      };
  }

  guardarNegocio({
    nombre,
    direccion: v("direccion", 120),
    telefono: v("telefono", 60),
    nit: v("nit", 40),
    mensajeTicket: v("mensajeTicket", 200),
  });
  guardarModulos({ tallas: fd.get("modulo_tallas") === "1", sucursales, lotes: fd.get("modulo_lotes") === "1" });
  revalidatePath("/", "layout");
  return { ok: "Configuración guardada." };
}
