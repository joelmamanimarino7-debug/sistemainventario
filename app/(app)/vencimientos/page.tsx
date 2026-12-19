import type { Metadata } from "next";
import Link from "next/link";
import { darDeBajaLote } from "@/app/actions/lotes";
import { BotonConfirmar } from "@/components/botones";
import { btnChico, btnPeligro, tdCls, thCls } from "@/components/estilos";
import { Miniatura } from "@/components/Foto";
import { EstadoVencimiento } from "@/components/Lotes";
import { Aviso, Encabezado, Tarjeta, Vacio } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { cantidad, dinero, fecha, nombreUnidad } from "@/lib/format";
import { type FiltroVencimiento, hayLotes, listarVencimientos } from "@/lib/lotes";
import { etiquetaSucursal, haySucursales } from "@/lib/sucursales";

export const metadata: Metadata = { title: "Vencimientos" };

const FILTROS: { valor: FiltroVencimiento; texto: string }[] = [
  { valor: "vencidos", texto: "Vencidos" },
  { valor: "30", texto: "Próximos 30 días" },
  { valor: "60", texto: "60 días" },
  { valor: "90", texto: "90 días" },
  { valor: "todos", texto: "Todos los lotes" },
];

export default async function VencimientosPage({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const yo = await exigirUsuario();
  const admin = yo.rol === "admin";
  const sp = await searchParams;
  const filtro = (FILTROS.some((f) => f.valor === sp.filtro) ? sp.filtro : "90") as FiltroVencimiento;
  const filas = listarVencimientos({ sucursal: yo.sucursalId, filtro });
  const sucursal = etiquetaSucursal(yo.sucursalId);
  const conSucursal = haySucursales() && yo.sucursalId == null;
  const vencido = filas.filter((f) => f.dias != null && f.dias < 0).reduce((s, f) => s + Math.round(f.stock * f.precio_costo), 0);

  return (
    <>
      <Encabezado
        titulo="Vencimientos"
        descripcion={`${sucursal ? `${sucursal} · ` : ""}Lotes con stock, del que vence antes al que vence después. Al vender sale primero el que vence antes.`}
      />
      {!hayLotes() && (
        <div className="mb-4">
          <Aviso tipo="error">El control de lotes y vencimientos está apagado: actívalo en Configuración y en cada producto que lo necesite.</Aviso>
        </div>
      )}
      <nav className="mb-4 flex flex-wrap gap-1" aria-label="Filtro">
        {FILTROS.map((f) => (
          <Link
            key={f.valor}
            href={`/vencimientos?filtro=${f.valor}`}
            className={`rounded-full px-3 py-1.5 text-sm ${
              filtro === f.valor ? "bg-gris-800 text-gris-50" : "bg-papel text-gris-700 ring-1 ring-gris-200 hover:bg-gris-50"
            }`}
          >
            {f.texto}
          </Link>
        ))}
      </nav>
      <Tarjeta className="overflow-hidden">
        {filas.length === 0 ? (
          <Vacio
            titulo={filtro === "vencidos" ? "No hay nada vencido" : "Nada vence en ese plazo"}
            texto="Aquí aparecen los lotes de los productos que controlan vencimiento."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className={thCls}>Producto</th>
                    <th className={thCls}>Lote</th>
                    {conSucursal && <th className={thCls}>Sucursal</th>}
                    <th className={thCls}>Vence</th>
                    <th className={thCls}>Estado</th>
                    <th className={`${thCls} text-right`}>Stock</th>
                    {admin && <th className={`${thCls} text-right`}>Valor a costo</th>}
                    {admin && <th className={thCls}></th>}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.id} className={f.dias != null && f.dias < 0 ? "bg-red-50/50" : "hover:bg-gris-50"}>
                      <td className={tdCls}>
                        <div className="flex items-center gap-3">
                          <Miniatura imagen={f.imagen} alt="" tam={36} />
                          <div className="min-w-0">
                            <Link href={`/productos/${f.producto_id}`} className="font-medium text-gris-900 hover:text-acento-700">
                              {f.producto}
                            </Link>
                            <p className="font-mono text-xs text-gris-500">{f.codigo_producto}</p>
                          </div>
                        </div>
                      </td>
                      <td className={`${tdCls} font-mono`}>{f.codigo ?? <span className="font-sans text-gris-400">—</span>}</td>
                      {conSucursal && <td className={`${tdCls} whitespace-nowrap text-gris-600`}>{f.sucursal}</td>}
                      <td className={`${tdCls} tabular whitespace-nowrap`}>{f.vence_en ? fecha(f.vence_en) : "—"}</td>
                      <td className={`${tdCls} whitespace-nowrap`}>
                        <EstadoVencimiento dias={f.dias} />
                      </td>
                      <td className={`${tdCls} tabular whitespace-nowrap text-right font-medium`}>
                        {cantidad(f.stock)} <span className="font-normal text-gris-500">{nombreUnidad(f.stock, f.unidad)}</span>
                      </td>
                      {admin && <td className={`${tdCls} tabular whitespace-nowrap text-right text-gris-600`}>{dinero(Math.round(f.stock * f.precio_costo))}</td>}
                      {admin && (
                        <td className={`${tdCls} text-right`}>
                          {f.dias != null && f.dias < 0 && (
                            <form action={darDeBajaLote}>
                              <input type="hidden" name="lote_id" value={f.id} />
                              <input type="hidden" name="volver" value={`/vencimientos?filtro=${filtro}`} />
                              <BotonConfirmar
                                className={`${btnPeligro} ${btnChico} whitespace-nowrap`}
                                mensaje={`¿Dar de baja ${cantidad(f.stock)} de «${f.producto}» (lote ${f.codigo ?? "sin código"})?\n\nQueda registrado como ajuste por producto vencido.`}
                              >
                                Dar de baja
                              </BotonConfirmar>
                            </form>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {admin && vencido > 0 && (
              <p className="border-t border-gris-100 px-4 py-2 text-sm text-red-700">Mercadería vencida en esta lista: {dinero(vencido)} a precio de costo.</p>
            )}
          </>
        )}
      </Tarjeta>
    </>
  );
}
