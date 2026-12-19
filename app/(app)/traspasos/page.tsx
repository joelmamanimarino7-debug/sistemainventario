import type { Metadata } from "next";
import Link from "next/link";
import { btnPrimario, tdCls, thCls } from "@/components/estilos";
import { Paginacion } from "@/components/Paginacion";
import { EstadoTraspasoEtiqueta } from "@/components/EstadoTraspaso";
import { Encabezado, Tarjeta, Vacio } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { cantidad, dinero, fecha } from "@/lib/format";
import { etiquetaSucursal } from "@/lib/sucursales";
import { type EstadoTraspaso, listarTraspasos } from "@/lib/traspasos";

export const metadata: Metadata = { title: "Traspasos" };

const FILTROS: { valor: EstadoTraspaso | ""; texto: string }[] = [
  { valor: "", texto: "Todos" },
  { valor: "en_camino", texto: "En camino" },
  { valor: "recibido", texto: "Recibidos" },
  { valor: "anulado", texto: "Anulados" },
];

export default async function TraspasosPage({ searchParams }: { searchParams: Promise<{ estado?: string; pagina?: string }> }) {
  const yo = await exigirUsuario();
  const sp = await searchParams;
  const estado = FILTROS.some((f) => f.valor && f.valor === sp.estado) ? (sp.estado as EstadoTraspaso) : undefined;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const { traspasos, total } = listarTraspasos({ sucursal: yo.sucursalId, estado, pagina });
  const sucursal = etiquetaSucursal(yo.sucursalId);

  return (
    <>
      <Encabezado
        titulo="Traspasos entre sucursales"
        descripcion={`${sucursal ? `${sucursal} · ` : ""}Mercadería que se pasa de una sucursal a otra. Entra al destino cuando allá confirman que llegó.`}
        acciones={
          yo.rol === "admin" && (
            <Link href="/traspasos/nuevo" className={btnPrimario}>
              ⇆ Nuevo traspaso
            </Link>
          )
        }
      />
      <nav className="mb-4 flex flex-wrap gap-1" aria-label="Estado">
        {FILTROS.map((f) => (
          <Link
            key={f.valor}
            href={f.valor ? `/traspasos?estado=${f.valor}` : "/traspasos"}
            className={`rounded-full px-3 py-1.5 text-sm ${
              (estado ?? "") === f.valor ? "bg-gris-800 text-gris-50" : "bg-papel text-gris-700 ring-1 ring-gris-200 hover:bg-gris-50"
            }`}
          >
            {f.texto}
          </Link>
        ))}
      </nav>
      <Tarjeta className="overflow-hidden">
        {traspasos.length === 0 ? (
          <Vacio titulo="No hay traspasos" texto="Cuando se envíe mercadería entre sucursales, aparecerá aquí." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className={thCls}>#</th>
                    <th className={thCls}>Enviado</th>
                    <th className={thCls}>De → a</th>
                    <th className={`${thCls} text-right`}>Unidades</th>
                    <th className={thCls}>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {traspasos.map((t) => {
                    const faltante = t.estado === "recibido" && (t.recibido ?? 0) < t.enviado;
                    const porRecibir = t.estado === "en_camino" && yo.sucursalId === t.destino_id;
                    return (
                      <tr key={t.id} className={`hover:bg-gris-50 ${porRecibir ? "bg-amber-50/60" : ""}`}>
                        <td className={tdCls}>
                          <Link href={`/traspasos/${t.id}`} className="font-medium text-acento-700 hover:underline">
                            #{t.id}
                          </Link>
                        </td>
                        <td className={`${tdCls} whitespace-nowrap`}>
                          {fecha(t.creado_en)}
                          <div className="text-xs text-gris-500">{t.enviado_por_nombre}</div>
                        </td>
                        <td className={`${tdCls} whitespace-nowrap`}>
                          {t.origen} → <span className="font-medium text-gris-900">{t.destino}</span>
                        </td>
                        <td className={`${tdCls} tabular text-right`}>
                          {cantidad(t.enviado)}
                          {faltante && <div className="text-xs text-red-700">llegaron {cantidad(t.recibido ?? 0)}</div>}
                        </td>
                        <td className={tdCls}>
                          <EstadoTraspasoEtiqueta estado={t.estado} faltante={faltante} />
                          {porRecibir && <div className="mt-0.5 text-xs font-medium text-amber-800">Por recibir aquí</div>}
                          {faltante && yo.rol === "admin" && <div className="text-xs text-gris-500">Faltante: {dinero(t.faltante_valor)}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Paginacion ruta="/traspasos" params={{ estado }} pagina={pagina} total={total} porPagina={50} />
          </>
        )}
      </Tarjeta>
    </>
  );
}
