import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClienteForm } from "@/components/Clientes";
import { Encabezado } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { obtenerCliente } from "@/lib/creditos";

export const metadata: Metadata = { title: "Editar cliente" };

export default async function EditarClientePage({ params }: { params: Promise<{ id: string }> }) {
  const yo = await exigirUsuario();
  const c = obtenerCliente(Number((await params).id));
  if (!c) notFound();
  return (
    <div className="max-w-3xl">
      <Encabezado titulo="Editar cliente" descripcion={c.nombre} volver={{ href: `/clientes/${c.id}`, texto: c.nombre }} />
      <ClienteForm cliente={c} esAdmin={yo.rol === "admin"} />
    </div>
  );
}
