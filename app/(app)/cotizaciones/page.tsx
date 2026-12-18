import type { Metadata } from "next";
import Link from "next/link";
import { btnPrimario, btnSecundario, inputCls, tdCls, thCls } from "@/components/estilos";
import { EtiquetaCotizacion } from "@/components/EtiquetaCotizacion";
import { Encabezado, Tarjeta, Vacio } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { type FiltroCotizaciones, listarCotizaciones } from "@/lib/cotizaciones";
import { dinero, fecha } from "@/lib/format";

export const metadata: Metadata = { title: "Cotizaciones" };

const FILTROS: { valor: FiltroCotizaciones; texto: string }[] = [
  { valor: "todas", texto: "Todas" },
  { valor: "pendientes", texto: "Pendientes" },
  { valor: "vendidas", texto: "Vendidas" },
  { valor: "anuladas", texto: "Anuladas" },
];

export default async function CotizacionesPage({ searchParams }: { searchParams: Promise<{ q?: string; filtro?: string }> }) {
  await exigirUsuario();
  const sp = await searchParams;
  const filtro = (FILTROS.some((f) => f.valor === sp.filtro) ? sp.filtro : "todas") as FiltroCotizaciones;
  const lista = listarCotizaciones(filtro, sp.q);

  return (
    <>
      <Encabezado
        titulo="Cotizaciones"
        descripcion="Proformas para tus clientes. No mueven el stock hasta que se convierten en venta."
        acciones={
          <Link href="/cotizaciones/nueva" className={btnPrimario}>
            + Nueva cotización
          </Link>
        }
      />
      <form method="get" className="mb-3 flex flex-wrap gap-2">
        <input type="hidden" name="filtro" value={filtro} />
        <input name="q" type="search" defaultValue={sp.q} placeholder="Buscar por cliente, NIT o número…" className={`${inputCls} min-w-0 flex-1`} />
        <button className={btnSecundario}>Buscar</button>
      </form>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTROS.map((f) => (
          <Link
            key={f.valor}
            href={`/cotizaciones?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), filtro: f.valor })}`}
            className={`rounded-full px-3 py-1 text-sm ${f.valor === filtro ? "bg-acento-700 text-white" : "bg-gris-100 text-gris-700 hover:bg-gris-200"}`}
          >
            {f.texto}
          </Link>
        ))}
      </div>
      <Tarjeta className="overflow-hidden">
        {lista.length === 0 ? (
          <Vacio
            titulo="No hay cotizaciones"
            accion={
              <Link href="/cotizaciones/nueva" className={btnPrimario}>
                Crear cotización
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className={thCls}>N.º</th>
                  <th className={thCls}>Fecha</th>
                  <th className={thCls}>Cliente</th>
                  <th className={thCls}>Válida hasta</th>
                  <th className={`${thCls} text-right`}>Total</th>
                  <th className={thCls}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((k) => (
                  <tr key={k.id} className="hover:bg-gris-50">
                    <td className={tdCls}>
                      <Link href={`/cotizaciones/${k.id}`} className="font-medium text-acento-700 hover:underline">
                        #{k.id}
                      </Link>
                    </td>
                    <td className={`${tdCls} whitespace-nowrap`}>{fecha(k.creado_en, false)}</td>
                    <td className={tdCls}>
                      {k.cliente ?? "—"}
                      {k.documento && <div className="text-xs text-gris-500">NIT/CI {k.documento}</div>}
                    </td>
                    <td className={`${tdCls} whitespace-nowrap`}>{fecha(k.valida_hasta, false)}</td>
                    <td className={`${tdCls} tabular text-right font-medium`}>{dinero(k.total)}</td>
                    <td className={tdCls}>
                      <EtiquetaCotizacion estado={k.estado_actual} />
                      {k.venta_id && (
                        <Link href={`/ventas/${k.venta_id}`} className="ml-2 text-xs text-acento-700 hover:underline">
                          Venta #{k.venta_id}
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>
    </>
  );
}
