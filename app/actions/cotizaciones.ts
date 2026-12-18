"use server";

import { revalidatePath } from "next/cache";
import { usuarioDeAccion } from "@/lib/auth";
import { obtenerCliente } from "@/lib/creditos";
import { db, ErrorNegocio, redondear } from "@/lib/db";
import { mensajeError } from "@/lib/forms";
import type { ResultadoOperacion } from "./entradas";

export type RenglonCotizacion = { productoId: number; cantidad: number; precioUnitario: number /* centavos */ };

export async function crearCotizacion(datos: {
  clienteId: number | null;
  clienteNombre: string | null;
  validezDias: number;
  descuento: number; // centavos
  nota: string | null;
  renglones: RenglonCotizacion[];
}): Promise<ResultadoOperacion> {
  try {
    const yo = await usuarioDeAccion();
    if (!datos.renglones.length) throw new ErrorNegocio("Agrega al menos un producto a la cotización.");
    if (!Number.isInteger(datos.validezDias) || datos.validezDias < 1 || datos.validezDias > 180)
      throw new ErrorNegocio("La validez debe ser de 1 a 180 días.");
    for (const r of datos.renglones) {
      if (!Number.isFinite(r.cantidad) || r.cantidad <= 0) throw new ErrorNegocio("Todas las cantidades deben ser mayores a 0.");
      if (!Number.isInteger(r.precioUnitario) || r.precioUnitario < 0) throw new ErrorNegocio("Hay un precio no válido.");
    }
    const cliente = datos.clienteId ? obtenerCliente(datos.clienteId) : undefined;
    if (datos.clienteId && !cliente) throw new ErrorNegocio("El cliente elegido no existe.");
    if (!cliente && !datos.clienteNombre?.trim()) throw new ErrorNegocio("Indica para quién es la cotización (elige o escribe el cliente).");
    const descuento = Math.max(0, Math.round(datos.descuento || 0));

    const id = db.transaction(() => {
      const lineas = datos.renglones.map((r) => {
        const prod = db.prepare("SELECT id, nombre, precio_venta, activo FROM productos WHERE id = ?").get(r.productoId) as
          | { id: number; nombre: string; precio_venta: number; activo: number }
          | undefined;
        if (!prod || !prod.activo) throw new ErrorNegocio(`El producto #${r.productoId} no existe o está dado de baja.`);
        // Igual que al vender: solo un administrador puede cotizar a un precio distinto del registrado.
        if (yo.rol !== "admin" && r.precioUnitario !== prod.precio_venta)
          throw new ErrorNegocio(`El precio de "${prod.nombre}" cambió. Quita el producto y vuelve a agregarlo.`);
        const cant = redondear(r.cantidad);
        return { ...r, cantidad: cant, subtotal: Math.round(cant * r.precioUnitario) };
      });
      const subtotal = lineas.reduce((s, l) => s + l.subtotal, 0);
      if (descuento > subtotal) throw new ErrorNegocio("El descuento no puede ser mayor que el subtotal.");
      const k = db
        .prepare(
          `INSERT INTO cotizaciones (cliente_id, cliente_nombre, validez_dias, subtotal, descuento, total, nota, usuario_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          cliente?.id ?? null,
          cliente ? null : datos.clienteNombre!.trim().slice(0, 120),
          datos.validezDias,
          subtotal,
          descuento,
          subtotal - descuento,
          datos.nota?.trim().slice(0, 1000) || null,
          yo.id,
        );
      const cotId = Number(k.lastInsertRowid);
      const ins = db.prepare(
        "INSERT INTO cotizacion_detalle (cotizacion_id, producto_id, cantidad, precio_unitario, subtotal) VALUES (?, ?, ?, ?, ?)",
      );
      for (const l of lineas) ins.run(cotId, l.productoId, l.cantidad, l.precioUnitario, l.subtotal);
      return cotId;
    })();
    revalidatePath("/cotizaciones");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mensajeError(e) };
  }
}

export async function anularCotizacion(fd: FormData) {
  await usuarioDeAccion();
  db.prepare("UPDATE cotizaciones SET estado = 'anulada' WHERE id = ? AND estado = 'pendiente'").run(Number(fd.get("id")));
  revalidatePath("/cotizaciones", "layout");
}
