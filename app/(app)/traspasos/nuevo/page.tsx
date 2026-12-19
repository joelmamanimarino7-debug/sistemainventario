import type { Metadata } from "next";
import { ElegirSucursal } from "@/components/Sucursales";
import { NuevoTraspaso } from "@/components/Traspasos";
import { Aviso, Encabezado } from "@/components/ui";
import { exigirAdmin } from "@/lib/auth";
import { obtenerParaOperacion } from "@/lib/data/productos";
import { listarSucursales, obtenerSucursal } from "@/lib/sucursales";

export const metadata: Metadata = { title: "Nuevo traspaso" };

export default async function NuevoTraspasoPage({ searchParams }: { searchParams: Promise<{ producto?: string }> }) {
  const yo = await exigirAdmin();
  const sp = await searchParams;
  const volver = { href: "/traspasos", texto: "Traspasos" };
  if (yo.sucursalId == null) {
    return (
      <>
        <Encabezado titulo="Nuevo traspaso" volver={volver} />
        <ElegirSucursal
          sucursales={listarSucursales()}
          accion="enviar mercadería (desde cuál sale)"
          volver={`/traspasos/nuevo${sp.producto ? `?producto=${Number(sp.producto)}` : ""}`}
        />
      </>
    );
  }
  const origen = obtenerSucursal(yo.sucursalId)!;
  const destinos = listarSucursales()
    .filter((s) => s.id !== origen.id)
    .map((s) => ({ id: s.id, nombre: s.nombre }));
  const productoInicial = sp.producto ? obtenerParaOperacion(Number(sp.producto), yo.sucursalId) : undefined;
  return (
    <>
      <Encabezado titulo="Nuevo traspaso" descripcion={`Enviar mercadería desde ${origen.nombre} a otra sucursal.`} volver={volver} />
      {destinos.length === 0 ? (
        <div className="max-w-xl">
          <Aviso tipo="error">Para enviar mercadería necesitas al menos otra sucursal activa. Créala en «Sucursales».</Aviso>
        </div>
      ) : (
        <NuevoTraspaso origen={origen.nombre} destinos={destinos} productoInicial={productoInicial} />
      )}
    </>
  );
}
