"use server";

import { revalidatePath } from "next/cache";
import { crearAjuste, type RenglonAjuste } from "@/lib/ajustes";
import { usuarioDeAccion } from "@/lib/auth";
import { MOTIVOS_AJUSTE } from "@/lib/config";
import { db, ErrorNegocio } from "@/lib/db";
import { mensajeError } from "@/lib/forms";
import { sucursalParaOperar } from "@/lib/sucursales";
import type { ResultadoOperacion } from "./entradas";

export async function registrarAjuste(datos: {
  motivo: string;
  nota: string | null;
  renglones: RenglonAjuste[];
}): Promise<ResultadoOperacion> {
  try {
    const yo = await usuarioDeAccion("admin");
    if (!(MOTIVOS_AJUSTE as readonly string[]).includes(datos.motivo)) throw new ErrorNegocio("Elige un motivo.");
    if (!datos.renglones.length) throw new ErrorNegocio("Agrega al menos un producto.");
    if (datos.motivo === "Otro" && !datos.nota?.trim()) throw new ErrorNegocio('Si el motivo es "Otro", explica el motivo en la nota.');
    const sucursalId = sucursalParaOperar(yo, "ajustar el stock");
    const id = db.transaction(() => crearAjuste({ ...datos, usuario: yo, sucursalId }))();
    if (id == null) throw new ErrorNegocio("No hay diferencias: el stock ya coincide con lo que escribiste.");
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mensajeError(e) };
  }
}
