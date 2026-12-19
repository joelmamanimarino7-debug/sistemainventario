"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { usuarioDeAccion } from "@/lib/auth";
import { idCajaAbierta } from "@/lib/caja";
import { METODOS_COBRO } from "@/lib/config";
import { obtenerCliente, situacionCredito } from "@/lib/creditos";
import { db, ErrorNegocio } from "@/lib/db";
import { dinero } from "@/lib/format";
import { sucursalParaOperar } from "@/lib/sucursales";
import { centavos, type EstadoForm, entero, mensajeError, texto } from "@/lib/forms";

export async function guardarCliente(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  let id: number | null = fd.get("id") ? Number(fd.get("id")) : null;
  try {
    const yo = await usuarioDeAccion();
    const nombre = texto(fd, "nombre");
    if (!nombre) return { error: "Revisa los campos marcados.", campos: { nombre: "El nombre o razón social es obligatorio." } };
    const datos = {
      nombre: nombre.slice(0, 120),
      documento: texto(fd, "documento")?.slice(0, 40) ?? null,
      contacto: texto(fd, "contacto")?.slice(0, 80) ?? null,
      telefono: texto(fd, "telefono")?.slice(0, 40) ?? null,
      email: texto(fd, "email")?.slice(0, 120) ?? null,
      direccion: texto(fd, "direccion")?.slice(0, 200) ?? null,
      notas: texto(fd, "notas")?.slice(0, 500) ?? null,
    };

    // Las condiciones de crédito solo las define un administrador.
    let credito: { credito: number; limite_credito: number | null; dias_credito: number } | null = null;
    if (yo.rol === "admin") {
      const limite = centavos(fd, "limite_credito");
      const dias = entero(fd, "dias_credito") ?? 30;
      const campos: Record<string, string> = {};
      if (limite != null && (Number.isNaN(limite) || limite < 0)) campos.limite_credito = "Escribe un monto válido (o déjalo vacío: sin límite).";
      if (dias < 0 || dias > 365) campos.dias_credito = "Entre 0 y 365 días.";
      if (Object.keys(campos).length) return { error: "Revisa los campos marcados.", campos };
      credito = { credito: fd.get("credito") === "1" ? 1 : 0, limite_credito: limite, dias_credito: dias };
    }

    if (id) {
      if (!obtenerCliente(id)) throw new ErrorNegocio("El cliente no existe.");
      db.prepare(
        `UPDATE clientes SET nombre=@nombre, documento=@documento, contacto=@contacto, telefono=@telefono,
           email=@email, direccion=@direccion, notas=@notas WHERE id=@id`,
      ).run({ ...datos, id });
      if (credito)
        db.prepare("UPDATE clientes SET credito=@credito, limite_credito=@limite_credito, dias_credito=@dias_credito WHERE id=@id").run({
          ...credito,
          id,
        });
    } else {
      const r = db
        .prepare(
          `INSERT INTO clientes (nombre, documento, contacto, telefono, email, direccion, notas, credito, limite_credito, dias_credito)
           VALUES (@nombre, @documento, @contacto, @telefono, @email, @direccion, @notas, @credito, @limite_credito, @dias_credito)`,
        )
        .run({ ...datos, ...(credito ?? { credito: 0, limite_credito: null, dias_credito: 30 }) });
      id = Number(r.lastInsertRowid);
    }
  } catch (e) {
    return { error: mensajeError(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/clientes/${id}?guardado=1`);
}

export async function cambiarEstadoCliente(fd: FormData) {
  await usuarioDeAccion("admin");
  const id = Number(fd.get("id"));
  db.prepare("UPDATE clientes SET activo = ? WHERE id = ?").run(fd.get("activo") === "1" ? 1 : 0, id);
  revalidatePath("/", "layout");
}

/** Pago de un cliente a cuenta de lo que compró a crédito. Entra a la caja abierta. */
export async function registrarCobro(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  try {
    const yo = await usuarioDeAccion();
    const clienteId = Number(fd.get("cliente_id"));
    const monto = centavos(fd, "monto");
    const metodo = String(fd.get("metodo_pago") ?? "efectivo");
    if (monto == null || Number.isNaN(monto) || monto <= 0)
      return { error: "Revisa los campos marcados.", campos: { monto: "Escribe el monto que paga el cliente." } };
    if (!METODOS_COBRO.some((m) => m.valor === metodo)) throw new ErrorNegocio("Elige cómo pagó el cliente.");

    // El cobro entra a la caja de la sucursal donde se recibe el pago.
    const sucursalId = sucursalParaOperar(yo, "registrar cobros");
    db.transaction(() => {
      const cliente = obtenerCliente(clienteId);
      if (!cliente) throw new ErrorNegocio("El cliente no existe.");
      const cajaId = idCajaAbierta(sucursalId, "registrar cobros");
      const { saldo } = situacionCredito(cliente);
      if (saldo <= 0) throw new ErrorNegocio("Este cliente no tiene deuda pendiente.");
      if (monto > saldo) throw new ErrorNegocio(`El cliente debe ${dinero(saldo)}; no se puede cobrar más que eso.`);
      db.prepare("INSERT INTO cobros (cliente_id, monto, metodo_pago, nota, caja_id, usuario_id) VALUES (?, ?, ?, ?, ?, ?)").run(
        clienteId,
        monto,
        metodo,
        texto(fd, "nota")?.slice(0, 200) ?? null,
        cajaId,
        yo.id,
      );
    })();
  } catch (e) {
    return { error: mensajeError(e) };
  }
  revalidatePath("/", "layout");
  return { ok: "Cobro registrado." };
}

/** Anula un cobro registrado por error (solo administradores). La deuda vuelve a quedar como estaba. */
export async function anularCobro(fd: FormData) {
  await usuarioDeAccion("admin");
  const id = Number(fd.get("id"));
  db.prepare("UPDATE cobros SET estado = 'anulado' WHERE id = ? AND estado = 'vigente'").run(id);
  revalidatePath("/", "layout");
}
