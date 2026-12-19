"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin, usuarioDeAccion } from "@/lib/auth";
import { db, ErrorNegocio, redondear, registrarMovimiento } from "@/lib/db";
import { mensajeError } from "@/lib/forms";
import { lotesParaAnular, lotesParaRecibir } from "@/lib/lotes";
import { sucursalActiva, sucursalParaOperar } from "@/lib/sucursales";
import type { ResultadoOperacion } from "./entradas";

export type RenglonTraspaso = { productoId: number; cantidad: number };

/**
 * Envía mercadería de la sucursal en la que se trabaja a otra. Sale del stock del origen ahora;
 * entra al destino cuando este confirma que la recibió.
 */
export async function enviarTraspaso(datos: { destinoId: number; nota: string | null; renglones: RenglonTraspaso[] }): Promise<ResultadoOperacion> {
  try {
    const yo = await usuarioDeAccion("admin");
    const origenId = sucursalParaOperar(yo, "enviar mercadería");
    const destino = sucursalActiva(datos.destinoId);
    if (!destino) throw new ErrorNegocio("Elige la sucursal a la que va la mercadería.");
    if (destino.id === origenId) throw new ErrorNegocio("La sucursal de destino tiene que ser otra.");
    if (!datos.renglones.length) throw new ErrorNegocio("Agrega al menos un producto.");
    const vistos = new Set<number>();
    for (const r of datos.renglones) {
      if (!Number.isFinite(r.cantidad) || r.cantidad <= 0) throw new ErrorNegocio("Todas las cantidades deben ser mayores a 0.");
      if (vistos.has(r.productoId)) throw new ErrorNegocio("Un producto aparece dos veces.");
      vistos.add(r.productoId);
    }

    const id = db.transaction(() => {
      const t = db
        .prepare("INSERT INTO traspasos (origen_id, destino_id, nota, enviado_por) VALUES (?, ?, ?, ?)")
        .run(origenId, destino.id, datos.nota?.trim() || null, yo.id);
      const traspasoId = Number(t.lastInsertRowid);
      const ins = db.prepare("INSERT INTO traspaso_detalle (traspaso_id, producto_id, enviado) VALUES (?, ?, ?)");
      for (const r of datos.renglones) {
        const cant = redondear(r.cantidad);
        ins.run(traspasoId, r.productoId, cant);
        // Lanza error (y deshace todo) si en el origen no hay suficiente.
        registrarMovimiento({
          productoId: r.productoId,
          sucursalId: origenId,
          tipo: "traspaso",
          cantidad: -cant,
          traspasoId,
          nota: `Enviado a ${destino.nombre}`,
          usuario: yo.nombre,
        });
      }
      return traspasoId;
    })();

    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mensajeError(e) };
  }
}

/**
 * La sucursal de destino confirma cuánto llegó de cada producto. Lo recibido entra a su stock;
 * la diferencia queda registrada como faltante del traspaso.
 */
export async function recibirTraspaso(datos: {
  traspasoId: number;
  nota: string | null;
  renglones: { detalleId: number; recibido: number }[];
}): Promise<ResultadoOperacion> {
  try {
    const yo = await usuarioDeAccion();
    const id = db.transaction(() => {
      const t = db
        .prepare(
          `SELECT t.id, t.estado, t.destino_id, so.nombre AS origen
           FROM traspasos t JOIN sucursales so ON so.id = t.origen_id WHERE t.id = ?`,
        )
        .get(datos.traspasoId) as { id: number; estado: string; destino_id: number; origen: string } | undefined;
      if (!t) throw new ErrorNegocio("El traspaso no existe.");
      if (t.estado !== "en_camino") throw new ErrorNegocio("Este traspaso ya fue recibido o anulado.");
      // Lo recibe un vendedor de la sucursal de destino o un administrador.
      if (yo.rol !== "admin" && yo.sucursalId !== t.destino_id)
        throw new ErrorNegocio("Solo la sucursal de destino puede recibir este traspaso.");

      const lineas = db.prepare("SELECT id, producto_id, enviado FROM traspaso_detalle WHERE traspaso_id = ?").all(t.id) as {
        id: number;
        producto_id: number;
        enviado: number;
      }[];
      const recibidos = new Map(datos.renglones.map((r) => [r.detalleId, r.recibido]));
      let faltaAlgo = false;
      const upd = db.prepare("UPDATE traspaso_detalle SET recibido = ? WHERE id = ?");
      for (const l of lineas) {
        const valor = recibidos.get(l.id);
        const recibido = redondear(valor == null ? l.enviado : valor);
        if (!Number.isFinite(recibido) || recibido < 0) throw new ErrorNegocio("Las cantidades recibidas no pueden ser negativas.");
        if (recibido > l.enviado) throw new ErrorNegocio("No se puede recibir más de lo que se envió.");
        if (recibido < l.enviado) faltaAlgo = true;
        upd.run(recibido, l.id);
        if (recibido > 0) {
          registrarMovimiento({
            productoId: l.producto_id,
            sucursalId: t.destino_id,
            tipo: "traspaso",
            cantidad: recibido,
            // Medicamentos: entran con el mismo lote y vencimiento con que salieron del origen.
            lotesExactos: lotesParaRecibir(t.id, l.producto_id, t.destino_id, recibido),
            traspasoId: t.id,
            nota: `Recibido de ${t.origen}`,
            usuario: yo.nombre,
          });
        }
      }
      if (faltaAlgo && !datos.nota?.trim()) throw new ErrorNegocio("Llegó menos de lo enviado: explica en la nota qué pasó.");
      db.prepare(
        `UPDATE traspasos SET estado = 'recibido', recibido_por = ?, recibido_en = datetime('now','localtime'), nota_recepcion = ?
         WHERE id = ?`,
      ).run(yo.id, datos.nota?.trim() || null, t.id);
      return t.id;
    })();
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mensajeError(e) };
  }
}

/** Anula un traspaso que todavía no se recibió: la mercadería vuelve al stock del origen. */
export async function anularTraspaso(fd: FormData) {
  const yo = await exigirAdmin();
  const id = Number(fd.get("id"));
  db.transaction(() => {
    const t = db.prepare("SELECT id, estado, origen_id FROM traspasos WHERE id = ?").get(id) as
      | { id: number; estado: string; origen_id: number }
      | undefined;
    if (!t) throw new ErrorNegocio("El traspaso no existe.");
    if (t.estado !== "en_camino") throw new ErrorNegocio("Solo se puede anular un traspaso que está en camino.");
    const lineas = db.prepare("SELECT producto_id, enviado FROM traspaso_detalle WHERE traspaso_id = ?").all(id) as {
      producto_id: number;
      enviado: number;
    }[];
    for (const l of lineas) {
      registrarMovimiento({
        productoId: l.producto_id,
        sucursalId: t.origen_id,
        tipo: "traspaso",
        cantidad: l.enviado,
        lotesExactos: lotesParaAnular({ traspasoId: id }, l.producto_id, "traspaso", l.enviado),
        traspasoId: id,
        nota: "Traspaso anulado: vuelve al origen",
        usuario: yo.nombre,
      });
    }
    db.prepare("UPDATE traspasos SET estado = 'anulado' WHERE id = ?").run(id);
  })();
  revalidatePath("/", "layout");
}
