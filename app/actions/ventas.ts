"use server";

import { revalidatePath } from "next/cache";
import { usuarioDeAccion } from "@/lib/auth";
import { idCajaAbierta } from "@/lib/caja";
import { METODOS_PAGO } from "@/lib/config";
import { obtenerCliente, situacionCredito } from "@/lib/creditos";
import { dinero } from "@/lib/format";
import { db, ErrorNegocio, redondear, registrarMovimiento } from "@/lib/db";
import { mensajeError } from "@/lib/forms";
import { sucursalParaOperar } from "@/lib/sucursales";
import type { ResultadoOperacion } from "./entradas";

export type RenglonVenta = { productoId: number; cantidad: number; precioUnitario: number /* centavos */ };

export async function registrarVenta(datos: {
  cliente: string | null; // nombre escrito a mano (cliente no registrado)
  clienteId?: number | null; // cliente registrado (obligatorio para vender a crédito)
  cotizacionId?: number | null; // si la venta sale de una cotización
  metodoPago: string;
  descuento: number; // centavos
  pagoCon: number | null; // centavos
  nota: string | null;
  renglones: RenglonVenta[];
}): Promise<ResultadoOperacion> {
  try {
    const yo = await usuarioDeAccion();
    if (!datos.renglones.length) throw new ErrorNegocio("La venta no tiene productos.");
    if (!METODOS_PAGO.some((m) => m.valor === datos.metodoPago)) throw new ErrorNegocio("Método de pago no válido.");
    for (const r of datos.renglones) {
      if (!Number.isFinite(r.cantidad) || r.cantidad <= 0) throw new ErrorNegocio("Todas las cantidades deben ser mayores a 0.");
      if (!Number.isInteger(r.precioUnitario) || r.precioUnitario < 0) throw new ErrorNegocio("Hay un precio no válido.");
    }
    const descuento = Math.max(0, Math.round(datos.descuento || 0));

    const sucursalId = sucursalParaOperar(yo, "vender");
    const id = db.transaction(() => {
      const cajaId = idCajaAbierta(sucursalId, "vender");
      const aCredito = datos.metodoPago === "credito";

      const cliente = datos.clienteId ? obtenerCliente(datos.clienteId) : undefined;
      if (datos.clienteId && (!cliente || !cliente.activo)) throw new ErrorNegocio("El cliente elegido no existe o está desactivado.");
      if (aCredito) {
        if (!cliente) throw new ErrorNegocio("Para vender a crédito elige un cliente registrado.");
        if (!cliente.credito)
          throw new ErrorNegocio(`"${cliente.nombre}" no tiene crédito habilitado. Un administrador puede habilitarlo en su ficha.`);
      }

      // Precios acordados en la cotización: el vendedor puede respetarlos aunque no pueda cambiar precios.
      let preciosCotizados: Map<number, number> | null = null;
      if (datos.cotizacionId) {
        const cot = db.prepare("SELECT estado FROM cotizaciones WHERE id = ?").get(datos.cotizacionId) as { estado: string } | undefined;
        if (!cot) throw new ErrorNegocio("La cotización no existe.");
        if (cot.estado !== "pendiente") throw new ErrorNegocio("Esa cotización ya se vendió o fue anulada.");
        preciosCotizados = new Map(
          (
            db.prepare("SELECT producto_id, precio_unitario FROM cotizacion_detalle WHERE cotizacion_id = ?").all(datos.cotizacionId) as {
              producto_id: number;
              precio_unitario: number;
            }[]
          ).map((d) => [d.producto_id, d.precio_unitario]),
        );
      }
      // Tomamos el costo vigente de cada producto para poder calcular la ganancia después.
      const lineas = datos.renglones.map((r) => {
        const prod = db
          .prepare("SELECT id, nombre, precio_costo, precio_venta, activo FROM productos WHERE id = ?")
          .get(r.productoId) as { id: number; nombre: string; precio_costo: number; precio_venta: number; activo: number } | undefined;
        if (!prod) throw new ErrorNegocio(`El producto #${r.productoId} no existe.`);
        if (!prod.activo) throw new ErrorNegocio(`"${prod.nombre}" está dado de baja y no se puede vender.`);
        // Solo un administrador puede vender a un precio distinto del registrado.
        if (yo.rol !== "admin" && r.precioUnitario !== prod.precio_venta && preciosCotizados?.get(prod.id) !== r.precioUnitario)
          throw new ErrorNegocio(`El precio de "${prod.nombre}" cambió o fue modificado. Quita el producto y vuelve a agregarlo.`);
        const cant = redondear(r.cantidad);
        return { ...r, cantidad: cant, costo: prod.precio_costo, subtotal: Math.round(cant * r.precioUnitario) };
      });

      const subtotal = lineas.reduce((s, l) => s + l.subtotal, 0);
      if (descuento > subtotal) throw new ErrorNegocio("El descuento no puede ser mayor que el subtotal.");
      const total = subtotal - descuento;
      if (datos.metodoPago === "efectivo" && datos.pagoCon != null && datos.pagoCon < total) {
        throw new ErrorNegocio("El efectivo recibido es menor que el total.");
      }
      if (aCredito && cliente!.limite_credito != null) {
        const { saldo } = situacionCredito(cliente!);
        const disponible = cliente!.limite_credito - Math.max(0, saldo);
        if (total > disponible)
          throw new ErrorNegocio(
            `Supera el límite de crédito de "${cliente!.nombre}": le quedan ${dinero(Math.max(0, disponible))} disponibles (debe ${dinero(Math.max(0, saldo))} de ${dinero(cliente!.limite_credito)}).`,
          );
      }

      const v = db
        .prepare(
          `INSERT INTO ventas (cliente, metodo_pago, subtotal, descuento, total, pago_con, nota, usuario_id, caja_id,
                               cliente_id, vence_en, cotizacion_id, sucursal_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                   CASE WHEN ? THEN date('now','localtime','+' || ? || ' days') END, ?, ?)`,
        )
        .run(
          cliente?.nombre ?? (datos.cliente?.trim() || null),
          datos.metodoPago,
          subtotal,
          descuento,
          total,
          datos.metodoPago === "efectivo" ? datos.pagoCon : null,
          datos.nota?.trim() || null,
          yo.id,
          cajaId,
          cliente?.id ?? null,
          aCredito ? 1 : 0,
          cliente?.dias_credito ?? 0,
          datos.cotizacionId ?? null,
          sucursalId,
        );
      const ventaId = Number(v.lastInsertRowid);
      if (datos.cotizacionId)
        db.prepare("UPDATE cotizaciones SET estado = 'vendida', venta_id = ? WHERE id = ?").run(ventaId, datos.cotizacionId);

      const ins = db.prepare(
        `INSERT INTO venta_detalle (venta_id, producto_id, cantidad, precio_unitario, costo_unitario, subtotal)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const l of lineas) {
        ins.run(ventaId, l.productoId, l.cantidad, l.precioUnitario, l.costo, l.subtotal);
        // Lanza error (y deshace toda la venta) si no hay stock suficiente.
        registrarMovimiento({ productoId: l.productoId, sucursalId, tipo: "venta", cantidad: -l.cantidad, ventaId, usuario: yo.nombre });
      }
      return ventaId;
    })();

    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: mensajeError(e) };
  }
}
