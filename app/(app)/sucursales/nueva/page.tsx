import type { Metadata } from "next";
import { FormSucursal } from "@/components/FormSucursal";
import { Encabezado } from "@/components/ui";
import { exigirAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Nueva sucursal" };

export default async function NuevaSucursalPage() {
  await exigirAdmin();
  return (
    <div className="max-w-3xl">
      <Encabezado
        titulo="Nueva sucursal"
        descripcion="Empieza sin mercadería: pásale productos con un traspaso o registra una entrada en ella."
        volver={{ href: "/sucursales", texto: "Sucursales" }}
      />
      <FormSucursal />
    </div>
  );
}
