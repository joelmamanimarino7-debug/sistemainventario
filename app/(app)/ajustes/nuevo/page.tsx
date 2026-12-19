import type { Metadata } from "next";
import { exigirAdmin } from "@/lib/auth";
import { NuevoAjuste } from "@/components/NuevoAjuste";
import { Encabezado } from "@/components/ui";
import { obtenerParaOperacion } from "@/lib/data/productos";
import { ElegirSucursal } from "@/components/Sucursales";
import { etiquetaSucursal, listarSucursales } from "@/lib/sucursales";

export const metadata: Metadata = { title: "Nuevo ajuste" };

export default async function NuevoAjustePage({ searchParams }: { searchParams: Promise<{ producto?: string }> }) {
  const yo = await exigirAdmin();
  const sp = await searchParams;
  if (yo.sucursalId == null) {
    return (
      <>
        <Encabezado titulo="Ajuste de inventario" />
        <ElegirSucursal sucursales={listarSucursales()} accion="ajustar el stock" volver="/ajustes/nuevo" />
      </>
    );
  }
  const sucursal = etiquetaSucursal(yo.sucursalId);
  const productoInicial = sp.producto ? obtenerParaOperacion(Number(sp.producto), yo.sucursalId) : undefined;
  return (
    <>
      <Encabezado
        titulo="Ajuste de inventario"
        descripcion={`${sucursal ? `${sucursal} · ` : ""}Corrige el stock cuando no coincide con lo que hay de verdad: conteos, roturas, pérdidas o uso interno.`}
        volver={{ href: "/ajustes", texto: "Ajustes" }}
      />
      <NuevoAjuste productoInicial={productoInicial} />
    </>
  );
}
