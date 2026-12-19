"use server";

import { revalidatePath } from "next/cache";
import { usuarioDeAccion } from "@/lib/auth";
import { db, ErrorNegocio, redondear, registrarMovimiento } from "@/lib/db";
import { mensajeError } from "@/lib/forms";
import { sucursalParaOperar } from "@/lib/sucursales";

export type RenglonEntrada = {
  productoId: number;
  cantidad: number;
  costoUnitario: number; // centavos
  /** Medicamentos: número de lote (opcional) y fecha de vencimiento YYYY-MM-DD (obligatoria). */
  lote?: string | null;
  vence?: string | null;
};

export type ResultadoOperacion = { ok: true; id: number } | { ok: false; error: string };

export async function registrarEntrada(datos: {
  proveedorId: number | null;
  referencia: string | null;
  nota: string | null;
  actualizarCosto: boolean;
  renglones: RenglonEntrada[];
}): Promise<ResultadoOperacion> {
  try {
    const yo = await usuarioDeAccion("admin");
    if (!datos.renglones.length) throw new ErrorNegocio("Agrega al menos un producto.");
    for (const r of datos.renglones) {
      if (!Number.isFinite(r.cantidad) || r.cantidad <= 0) throw new ErrorNegocio("Todas las cantidades deben ser mayores a 0.");
      if (!Number.isInteger(r.costoUnitario) || r.costoUnitario < 0) throw new ErrorNegocio("Hay un costo no válido.");
    }

    const sucursalId = sucursalParaOperar(yo, "registrar mercadería que llega");
    const id = db.transaction(() => {
      // Los productos con control de vencimiento necesitan la fecha de cada lote que llega.
      for (const r of datos.renglones) {
        const p = db.prepare("SELECT nombre, controla_vencimiento FROM productos WHERE id = ?").get(r.productoId) as
          | { nombre: string; controla_vencimiento: number }
          | undefined;
        if (!p) throw new ErrorNegocio(`El producto #${r.productoId} no existe.`);
        if (p.controla_vencimiento && !(r.vence && /^\d{4}-\d{2}-\d{2}$/.test(r.vence)))
          throw new ErrorNegocio(`Escribe la fecha de vencimiento de "${p.nombre}".`);
        if (!p.controla_vencimiento) {
          r.lote = null;
          r.vence = null;
        }
      }
      const total = datos.renglones.reduce((s, r) => s + Math.round(r.cantidad * r.costoUnitario), 0);
      const e = db
        .prepare("INSERT INTO entradas (proveedor_id, referencia, nota, total, usuario_id, sucursal_id) VALUES (?, ?, ?, ?, ?, ?)")
        .run(datos.proveedorId, datos.referencia?.trim() || null, datos.nota?.trim() || null, total, yo.id, sucursalId);
      const entradaId = Number(e.lastInsertRowid);

      const insDetalle = db.prepare(
        "INSERT INTO entrada_detalle (entrada_id, producto_id, cantidad, costo_unitario, subtotal, lote, vence_en) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );
      for (const r of datos.renglones) {
        const cant = redondear(r.cantidad);
        const lote = r.lote?.trim().slice(0, 40) || null;
        insDetalle.run(entradaId, r.productoId, cant, r.costoUnitario, Math.round(cant * r.costoUnitario), lote, r.vence ?? null);
        registrarMovimiento({
          productoId: r.productoId,
          sucursalId,
          tipo: "entrada",
          cantidad: cant,
          entradaId,
          usuario: yo.nombre,
          lote: r.vence ? { codigo: lote, vence: r.vence } : null,
        });
        if (datos.actualizarCosto) {
          db.prepare("UPDATE productos SET precio_costo = ? WHERE id = ?").run(r.costoUnitario, r.productoId);
        }
      }
      return entradaId;
    })();

    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mensajeError(e) };
  }
}
