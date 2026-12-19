"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cambiarSucursalDeSesion, exigirAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { type EstadoForm, mensajeError, texto } from "@/lib/forms";
import { PRINCIPAL, sucursalActiva } from "@/lib/sucursales";

/** El administrador elige en qué sucursal trabaja ("" = ver todas). */
export async function elegirSucursal(fd: FormData) {
  await exigirAdmin();
  const valor = String(fd.get("sucursal") ?? "");
  const id = valor === "" ? null : Number(valor);
  if (id != null && !sucursalActiva(id)) return;
  await cambiarSucursalDeSesion(id);
  revalidatePath("/", "layout");
  const volver = String(fd.get("volver") ?? "");
  if (volver.startsWith("/") && !volver.startsWith("//")) redirect(volver);
}

/** Crea o edita una sucursal. */
export async function guardarSucursal(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const id = fd.get("id") ? Number(fd.get("id")) : null;
  const nombre = texto(fd, "nombre")?.slice(0, 60);
  const direccion = texto(fd, "direccion")?.slice(0, 120) ?? null;
  const telefono = texto(fd, "telefono")?.slice(0, 60) ?? null;
  const activo = !id || fd.get("activo") === "1" ? 1 : 0;
  if (!nombre) return { error: "Escribe el nombre de la sucursal.", campos: { nombre: "Obligatorio." } };
  if (id === PRINCIPAL && !activo) return { error: "La sucursal principal no se puede desactivar." };

  if (id && !activo) {
    // No se desactiva una sucursal con mercadería, una caja abierta o traspasos pendientes.
    const stock = (db.prepare("SELECT IFNULL(SUM(stock),0) AS s FROM existencias WHERE sucursal_id = ?").get(id) as { s: number }).s;
    if (stock > 0) return { error: "Esta sucursal todavía tiene mercadería. Pásala a otra sucursal con un traspaso antes de desactivarla." };
    if (db.prepare("SELECT 1 FROM cajas WHERE sucursal_id = ? AND estado = 'abierta'").get(id))
      return { error: "Esta sucursal tiene la caja abierta. Ciérrala antes de desactivarla." };
    if (db.prepare("SELECT 1 FROM traspasos WHERE (origen_id = ? OR destino_id = ?) AND estado = 'en_camino'").get(id, id))
      return { error: "Esta sucursal tiene traspasos en camino. Recíbelos o anúlalos antes de desactivarla." };
    if (db.prepare("SELECT 1 FROM usuarios WHERE sucursal_id = ? AND activo = 1 AND rol = 'vendedor'").get(id))
      return { error: "Hay vendedores asignados a esta sucursal. Cámbialos de sucursal antes de desactivarla." };
  }

  try {
    if (id) {
      db.prepare("UPDATE sucursales SET nombre = ?, direccion = ?, telefono = ?, activo = ? WHERE id = ?").run(
        nombre,
        direccion,
        telefono,
        activo,
        id,
      );
    } else {
      db.prepare("INSERT INTO sucursales (nombre, direccion, telefono) VALUES (?, ?, ?)").run(nombre, direccion, telefono);
    }
  } catch (e) {
    const msg = mensajeError(e);
    if (msg.includes("ese nombre")) return { error: "Ya existe una sucursal con ese nombre.", campos: { nombre: "Ya existe." } };
    return { error: msg };
  }
  revalidatePath("/", "layout");
  redirect("/sucursales?guardado=1");
}
