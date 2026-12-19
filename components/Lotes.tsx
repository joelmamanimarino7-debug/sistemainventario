import { darDeBajaLote } from "@/app/actions/lotes";
import type { Lote } from "@/lib/lotes";
import { DIAS_AVISO } from "@/lib/lotes";
import { cantidad, fecha } from "@/lib/format";
import { BotonConfirmar } from "./botones";
import { btnChico, btnPeligro, tdCls, thCls } from "./estilos";
import { Etiqueta, Tarjeta } from "./ui";

/** Estado de un lote según su fecha: vencido, por vencer (≤ DIAS_AVISO días) o vigente. */
export function EstadoVencimiento({ dias }: { dias: number | null }) {
  if (dias == null) return <Etiqueta>Sin fecha</Etiqueta>;
  if (dias < 0) return <Etiqueta tono="rojo">Vencido hace {-dias} {dias === -1 ? "día" : "días"}</Etiqueta>;
  if (dias === 0) return <Etiqueta tono="rojo">Vence hoy</Etiqueta>;
  if (dias <= 30) return <Etiqueta tono="rojo">Vence en {dias} {dias === 1 ? "día" : "días"}</Etiqueta>;
  if (dias <= DIAS_AVISO) return <Etiqueta tono="ambar">Vence en {dias} días</Etiqueta>;
  return <Etiqueta tono="verde">Vigente</Etiqueta>;
}

/** Lotes de un producto en la ficha del producto. */
export function TarjetaLotes({
  lotes,
  unidad,
  admin,
  conSucursal,
  volver,
}: {
  lotes: Lote[];
  unidad: string;
  admin: boolean;
  conSucursal: boolean;
  volver: string;
}) {
  return (
    <Tarjeta titulo="Lotes y vencimientos" className="mb-6 overflow-hidden">
      {lotes.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-gris-500">No hay lotes con stock. Se crean al registrar una entrada.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className={thCls}>Lote</th>
                {conSucursal && <th className={thCls}>Sucursal</th>}
                <th className={thCls}>Vence</th>
                <th className={thCls}>Estado</th>
                <th className={`${thCls} text-right`}>Stock</th>
                {admin && <th className={thCls}></th>}
              </tr>
            </thead>
            <tbody>
              {lotes.map((l, i) => (
                <tr key={l.id} className={l.dias != null && l.dias < 0 ? "bg-red-50/50" : ""}>
                  <td className={`${tdCls} font-mono`}>
                    {l.codigo ?? <span className="font-sans text-gris-400">sin código</span>}
                    {i === lotes.findIndex((x) => x.dias == null || x.dias >= 0) && (
                      <span className="ml-2 font-sans text-xs text-acento-700">se vende primero</span>
                    )}
                  </td>
                  {conSucursal && <td className={`${tdCls} whitespace-nowrap text-gris-600`}>{l.sucursal}</td>}
                  <td className={`${tdCls} tabular whitespace-nowrap`}>{l.vence_en ? fecha(l.vence_en) : "—"}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    <EstadoVencimiento dias={l.dias} />
                  </td>
                  <td className={`${tdCls} tabular whitespace-nowrap text-right font-medium`}>
                    {cantidad(l.stock)} <span className="font-normal text-gris-500">{unidad}</span>
                  </td>
                  {admin && (
                    <td className={`${tdCls} text-right`}>
                      {l.dias != null && l.dias < 0 && (
                        <form action={darDeBajaLote}>
                          <input type="hidden" name="lote_id" value={l.id} />
                          <input type="hidden" name="volver" value={volver} />
                          <BotonConfirmar
                            className={`${btnPeligro} ${btnChico} whitespace-nowrap`}
                            mensaje={`¿Dar de baja ${cantidad(l.stock)} ${unidad} del lote ${l.codigo ?? "sin código"}?\n\nQueda registrado como ajuste por producto vencido.`}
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
      )}
    </Tarjeta>
  );
}
