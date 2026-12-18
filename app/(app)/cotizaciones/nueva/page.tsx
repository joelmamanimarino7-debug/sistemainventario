import type { Metadata } from "next";
import { NuevaCotizacion } from "@/components/NuevaCotizacion";
import { Encabezado } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { clienteParaOperacion } from "@/lib/creditos";

export const metadata: Metadata = { title: "Nueva cotización" };

export default async function NuevaCotizacionPage({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const yo = await exigirUsuario();
  const sp = await searchParams;
  const info = sp.cliente ? clienteParaOperacion(Number(sp.cliente)) : null;
  return (
    <>
      <Encabezado titulo="Nueva cotización" volver={{ href: "/cotizaciones", texto: "Cotizaciones" }} />
      <NuevaCotizacion
        puedeCambiarPrecio={yo.rol === "admin"}
        clienteInicial={info ? { id: info.id, nombre: info.nombre, info } : undefined}
      />
    </>
  );
}
