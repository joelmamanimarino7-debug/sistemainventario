import type { Metadata } from "next";
import Link from "next/link";
import { FormAbrirCaja } from "@/components/Caja";
import { NuevaVenta, type VentaInicial } from "@/components/NuevaVenta";
import { Aviso } from "@/components/ui";
import { Encabezado, Tarjeta } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { cajaAbierta } from "@/lib/caja";
import { obtenerCotizacion } from "@/lib/cotizaciones";
import { clienteParaOperacion } from "@/lib/creditos";
import { obtenerParaOperacion } from "@/lib/data/productos";
import { centavosAInput } from "@/lib/format";
import { fecha } from "@/lib/format";
import { ElegirSucursal } from "@/components/Sucursales";
import { etiquetaSucursal, listarSucursales } from "@/lib/sucursales";

export const metadata: Metadata = { title: "Nueva venta" };

/** Arma la venta inicial desde una cotización pendiente (?cotizacion=) o con un cliente elegido (?cliente=). */
function ventaInicial(
  sp: { cotizacion?: string; cliente?: string },
  sucursalId: number,
): { inicial?: VentaInicial; aviso?: string; clave: string } {
  if (sp.cotizacion) {
    const datos = obtenerCotizacion(Number(sp.cotizacion));
    if (!datos) return { aviso: "Esa cotización no existe.", clave: "sin" };
    const { cotizacion: k, detalle } = datos;
    if (k.estado !== "pendiente") return { aviso: `La cotización #${k.id} ya está ${k.estado}.`, clave: "sin" };
    const renglones = detalle.flatMap((d) => {
      const producto = obtenerParaOperacion(d.producto_id, sucursalId);
      return producto ? [{ producto, cantidad: String(d.cantidad), precio: centavosAInput(d.precio_unitario) }] : [];
    });
    const info = k.cliente_id ? clienteParaOperacion(k.cliente_id) : null;
    return {
      clave: `cot-${k.id}`,
      inicial: {
        cotizacionId: k.id,
        renglones,
        cliente: info ? { id: info.id, nombre: info.nombre, info } : { id: null, nombre: k.cliente ?? "", info: null },
        descuento: k.descuento ? centavosAInput(k.descuento) : "",
        nota: `Cotización #${k.id}`,
      },
      aviso: renglones.length < detalle.length ? "Algunos productos de la cotización ya no están disponibles y no se cargaron." : undefined,
    };
  }
  if (sp.cliente) {
    const info = clienteParaOperacion(Number(sp.cliente));
    if (info)
      return { clave: `cli-${info.id}`, inicial: { cotizacionId: 0, renglones: [], cliente: { id: info.id, nombre: info.nombre, info }, descuento: "", nota: "" } };
  }
  return { clave: "nueva" };
}

export default async function NuevaVentaPage({ searchParams }: { searchParams: Promise<{ cotizacion?: string; cliente?: string }> }) {
  const yo = await exigirUsuario();
  if (yo.sucursalId == null) {
    return (
      <>
        <Encabezado titulo="Nueva venta" />
        <ElegirSucursal sucursales={listarSucursales()} accion="vender" volver="/ventas/nueva" />
      </>
    );
  }
  const caja = cajaAbierta(yo.sucursalId);
  const { inicial, aviso, clave } = ventaInicial(await searchParams, yo.sucursalId);
  const sucursal = etiquetaSucursal(yo.sucursalId);

  if (!caja) {
    return (
      <>
        <Encabezado titulo="Nueva venta" descripcion={sucursal ?? undefined} />
        <Tarjeta titulo="La caja está cerrada" className="max-w-md">
          <div className="p-4">
            <p className="mb-4 text-sm text-gris-600">
              Para vender hay que abrir la caja: así cada venta queda en el turno y al final del día se puede cuadrar el
              efectivo.
            </p>
            <FormAbrirCaja />
          </div>
        </Tarjeta>
      </>
    );
  }

  return (
    <>
      <Encabezado
        titulo="Nueva venta"
        descripcion={
          <>
            {sucursal && <>{sucursal} · </>}Caja abierta desde el {fecha(caja.abierta_en)} ·{" "}
            <Link href="/caja" className="text-acento-700 hover:underline">
              ver caja
            </Link>
          </>
        }
      />
      {aviso && (
        <div className="mb-4">
          <Aviso tipo="error">{aviso}</Aviso>
        </div>
      )}
      <NuevaVenta key={clave} puedeCambiarPrecio={yo.rol === "admin"} inicial={inicial} />
    </>
  );
}
