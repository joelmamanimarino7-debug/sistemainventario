import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { anularCotizacion } from "@/app/actions/cotizaciones";
import { BotonImprimir } from "@/components/BotonImprimir";
import { BotonConfirmar } from "@/components/botones";
import { btnFantasma, btnPrimario } from "@/components/estilos";
import { EtiquetaCotizacion } from "@/components/EtiquetaCotizacion";
import { Aviso, Encabezado } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { obtenerCotizacion } from "@/lib/cotizaciones";
import { cantidad, dinero, fecha, nombreUnidad } from "@/lib/format";
import { obtenerNegocio } from "@/lib/negocio";

export const metadata: Metadata = { title: "Cotización" };

export default async function CotizacionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nueva?: string }>;
}) {
  await exigirUsuario();
  const datos = obtenerCotizacion(Number((await params).id));
  if (!datos) notFound();
  const sp = await searchParams;
  const { cotizacion: k, detalle } = datos;
  const negocio = obtenerNegocio();
  const numero = String(k.id).padStart(6, "0");
  const pendiente = k.estado === "pendiente";

  return (
    <>
      <div className="print:hidden">
        <Encabezado
          titulo={
            <span className="flex flex-wrap items-center gap-2">
              Cotización #{k.id} <EtiquetaCotizacion estado={k.estado_actual} />
            </span>
          }
          descripcion={`${fecha(k.creado_en)} · válida hasta el ${fecha(k.valida_hasta, false)}${k.usuario ? ` · hizo ${k.usuario}` : ""}`}
          volver={{ href: "/cotizaciones", texto: "Cotizaciones" }}
          acciones={
            <>
              <BotonImprimir />
              {pendiente && (
                <Link
                  href={`/ventas/nueva?cotizacion=${k.id}`}
                  className={btnPrimario}
                >
                  Convertir en venta
                </Link>
              )}
              {pendiente && (
                <form action={anularCotizacion}>
                  <input type="hidden" name="id" value={k.id} />
                  <BotonConfirmar
                    className={btnFantasma}
                    mensaje={`¿Anular la cotización #${k.id}? Ya no se podrá convertir en venta.`}
                  >
                    Anular
                  </BotonConfirmar>
                </form>
              )}
            </>
          }
        />
        {sp.nueva && (
          <div className="mb-4">
            <Aviso tipo="ok">
              Cotización guardada. Puedes imprimirla o guardarla como PDF para
              enviarla.
            </Aviso>
          </div>
        )}
        {k.estado_actual === "vencida" && (
          <div className="mb-4">
            <Aviso tipo="error">
              Esta cotización pasó su fecha de validez. Revisa precios y stock
              antes de venderla.
            </Aviso>
          </div>
        )}
        {k.venta_id && (
          <div className="mb-4">
            <Aviso tipo="ok">
              Se vendió en la{" "}
              <Link
                href={`/ventas/${k.venta_id}`}
                className="font-semibold underline"
              >
                venta #{k.venta_id}
              </Link>
              .
            </Aviso>
          </div>
        )}
      </div>

      {/* Documento de la cotización (lo que se imprime) */}
      <article className="mx-auto max-w-4xl rounded-2xl border border-gris-200 bg-papel p-5 shadow-sm sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-acento-700 pb-5">
          <div>
            <p className="font-display text-2xl font-semibold text-gris-900">
              {negocio.nombre}
            </p>
            <div className="mt-1 space-y-0.5 text-sm text-gris-600">
              {negocio.nit && <p>NIT {negocio.nit}</p>}
              {negocio.direccion && <p>{negocio.direccion}</p>}
              {negocio.telefono && <p>Tel. {negocio.telefono}</p>}
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-acento-700">
              Cotización
            </p>
            <p className="font-display text-2xl font-semibold text-gris-900">
              N.º {numero}
            </p>
            <p className="mt-1 text-sm text-gris-600">
              Fecha: {fecha(k.creado_en, false)}
            </p>
            <p className="text-sm text-gris-600">
              Válida hasta: {fecha(k.valida_hasta, false)}
            </p>
          </div>
        </header>

        <section className="mt-5 rounded-xl bg-gris-50 px-4 py-3 text-sm print:bg-transparent print:px-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gris-500">
            Cliente
          </p>
          <p className="mt-0.5 font-medium text-gris-900">{k.cliente ?? "—"}</p>
          <p className="text-gris-600">
            {[
              k.documento && `NIT/CI ${k.documento}`,
              k.telefono && `Tel. ${k.telefono}`,
              k.direccion,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </section>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gris-300 text-[11px] uppercase tracking-[0.08em] text-gris-500">
                <th className="hidden py-2 pr-2 sm:table-cell print:table-cell">
                  Código
                </th>
                <th className="py-2 pr-2">Descripción</th>
                <th className="py-2 pr-2 text-right">Cantidad</th>
                <th className="py-2 pr-2 text-right">Precio unit.</th>
                <th className="py-2 text-right">Importe</th>
              </tr>
            </thead>
            <tbody>
              {detalle.map((d) => (
                <tr key={d.id} className="border-b border-gris-100 align-top">
                  <td className="hidden py-2.5 pr-2 font-mono text-xs text-gris-600 sm:table-cell print:table-cell">
                    {d.codigo}
                  </td>
                  <td className="py-2.5 pr-2 text-gris-900">{d.producto}</td>
                  <td className="tabular py-2.5 pr-2 text-right whitespace-nowrap">
                    {cantidad(d.cantidad)} {nombreUnidad(d.cantidad, d.unidad)}
                  </td>
                  <td className="tabular py-2.5 pr-2 text-right whitespace-nowrap">
                    {dinero(d.precio_unitario)}
                  </td>
                  <td className="tabular py-2.5 text-right font-medium whitespace-nowrap">
                    {dinero(d.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <dl className="w-full max-w-xs space-y-1 text-sm">
            {k.descuento > 0 && (
              <>
                <div className="flex justify-between text-gris-600">
                  <dt>Subtotal</dt>
                  <dd className="tabular">{dinero(k.subtotal)}</dd>
                </div>
                <div className="flex justify-between text-gris-600">
                  <dt>Descuento</dt>
                  <dd className="tabular">−{dinero(k.descuento)}</dd>
                </div>
              </>
            )}
            <div className="flex justify-between border-t border-gris-300 pt-2 text-base font-semibold text-gris-900">
              <dt>Total</dt>
              <dd className="tabular">{dinero(k.total)}</dd>
            </div>
          </dl>
        </div>

        {k.nota && (
          <section className="mt-6 text-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gris-500">
              Condiciones
            </p>
            <p className="mt-1 whitespace-pre-line text-gris-700">{k.nota}</p>
          </section>
        )}

        <footer className="mt-8 border-t border-gris-200 pt-3 text-xs text-gris-500">
          Precios en bolivianos (Bs). Cotización válida hasta el{" "}
          {fecha(k.valida_hasta, false)}, sujeta a disponibilidad de stock.
        </footer>
      </article>
    </>
  );
}
