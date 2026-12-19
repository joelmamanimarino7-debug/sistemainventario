import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormSucursal } from "@/components/FormSucursal";
import { Encabezado } from "@/components/ui";
import { exigirAdmin } from "@/lib/auth";
import { obtenerSucursal } from "@/lib/sucursales";

export const metadata: Metadata = { title: "Editar sucursal" };

export default async function EditarSucursalPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirAdmin();
  const s = obtenerSucursal(Number((await params).id));
  if (!s) notFound();
  return (
    <div className="max-w-3xl">
      <Encabezado titulo={s.nombre} descripcion="Editar sucursal" volver={{ href: "/sucursales", texto: "Sucursales" }} />
      <FormSucursal sucursal={s} />
    </div>
  );
}
