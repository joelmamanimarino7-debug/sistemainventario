import type { Metadata } from "next";
import { ClienteForm } from "@/components/Clientes";
import { Encabezado } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";

export const metadata: Metadata = { title: "Nuevo cliente" };

export default async function NuevoClientePage() {
  const yo = await exigirUsuario();
  return (
    <div className="max-w-3xl">
      <Encabezado titulo="Nuevo cliente" volver={{ href: "/clientes", texto: "Clientes" }} />
      <ClienteForm esAdmin={yo.rol === "admin"} />
    </div>
  );
}
