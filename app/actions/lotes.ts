"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { crearAjuste } from "@/lib/ajustes";
import { exigirAdmin } from "@/lib/auth";
import { db, ErrorNegocio } from "@/lib/db";

/**
 * Da de baja todo lo que queda de un lote (normalmente vencido). Queda como un ajuste de inventario
 * con motivo «Producto vencido», valorizado a precio de costo.
 */
export async function darDeBajaLote(fd: FormData) {
  const yo = await exigirAdmin();
  const loteId = Number(fd.get("lote_id"));
  const ajusteId = db.transaction(() => {
    const l = db
      .prepare(
        `SELECT l.id, l.producto_id, l.sucursal_id, l.codigo, l.vence_en, l.stock,
                (l.vence_en IS NOT NULL AND l.vence_en < date('now','localtime')) AS vencido
         FROM lotes l JOIN productos p ON p.id = l.producto_id WHERE l.id = ?`,
      )
      .get(loteId) as
      | { id: number; producto_id: number; sucursal_id: number; codigo: string | null; vence_en: string | null; stock: number; vencido: number }
      | undefined;
    if (!l) throw new ErrorNegocio("El lote no existe.");
    if (l.stock <= 0) throw new ErrorNegocio("Ese lote ya no tiene stock.");
    return crearAjuste({
      motivo: l.vencido ? "Producto vencido" : "Producto dañado o roto",
      nota: `Baja del lote ${l.codigo ?? "sin código"}${l.vence_en ? ` (vence ${l.vence_en.split("-").reverse().join("/")})` : ""}`,
      renglones: [{ productoId: l.producto_id, modo: "diferencia", valor: -l.stock, loteId: l.id }],
      usuario: yo,
      sucursalId: l.sucursal_id,
    });
  })();
  revalidatePath("/", "layout");
  const volver = String(fd.get("volver") ?? "");
  if (ajusteId && !volver) redirect(`/ajustes/${ajusteId}?nuevo=1`);
  if (volver.startsWith("/") && !volver.startsWith("//")) redirect(volver);
}
