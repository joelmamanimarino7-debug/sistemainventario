import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { anularTraspaso } from "@/app/actions/traspasos";
import { BotonConfirmar } from "@/components/botones";
import { EstadoTraspasoEtiqueta } from "@/components/EstadoTraspaso";
import { btnPeligro, tdCls, thCls } from "@/components/estilos";
import { Miniatura } from "@/components/Foto";
import { RecibirTraspaso } from "@/components/Traspasos";
import { Aviso, Dato, Encabezado, Tarjeta } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { cantidad, dinero, fecha, nombreUnidad } from "@/lib/format";
import { obtenerTraspaso } from "@/lib/traspasos";

export const metadata: Metadata = { title: "Traspaso" };

export default async function TraspasoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ enviado?: string; recibido?: string }>;
}) {
  const yo = await exigirUsuario();
  const admin = yo.rol === "admin";
  const sp = await searchParams;
  const datos = obtenerTraspaso(Number((await params).id));
  if (!datos) notFound();
  const { traspaso: t, detalle } = datos;
  const puedeRecibir = t.estado === "en_camino" && (admin || yo.sucursalId === t.destino_id);
  const faltante = t.estado === "recibido" && (t.recibido ?? 0) < t.enviado;

  return (
    <>
      <Encabezado
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            Traspaso #{t.id} <EstadoTraspasoEtiqueta estado={t.estado} faltante={faltante} />
          </span>
        }
        descripcion={`${t.origen} → ${t.destino}`}
        volver={{ href: "/traspasos", texto: "Traspasos" }}
        acciones={
          admin &&
          t.estado === "en_camino" && (
            <form action={anularTraspaso}>
              <input type="hidden" name="id" value={t.id} />
              <BotonConfirmar
                className={btnPeligro}
                mensaje={`¿Anular el traspaso #${t.id}?\n\nLa mercadería vuelve al stock de ${t.origen}.`}
              >
                Anular
              </BotonConfirmar>
            </form>
          )
        }
      />
      {(sp.enviado || sp.recibido) && (
        <div className="mb-4">
          <Aviso tipo="ok">
            {sp.enviado
              ? `Mercadería enviada. Ya salió del stock de ${t.origen}; entrará a ${t.destino} cuando allá confirmen que llegó.`
              : `Recibido. La mercadería ya está en el stock de ${t.destino}.`}
          </Aviso>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Tarjeta className="self-start overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className={thCls}>Producto</th>
                  <th className={`${thCls} text-right`}>Enviado</th>
                  <th className={`${thCls} text-right`}>Recibido</th>
                  {faltante && <th className={`${thCls} text-right`}>Faltó</th>}
                </tr>
              </thead>
              <tbody>
                {detalle.map((d) => {
                  const falta = d.recibido != null ? d.enviado - d.recibido : 0;
                  return (
                    <tr key={d.id}>
                      <td className={tdCls}>
                        <div className="flex items-center gap-3">
                          <Miniatura imagen={d.imagen} alt="" tam={40} />
                          <div className="min-w-0">
                            <Link href={`/productos/${d.producto_id}`} className="font-medium text-gris-900 hover:text-acento-700">
                              {d.producto}
                            </Link>
                            <p className="font-mono text-xs text-gris-500">{d.codigo}</p>
                          </div>
                        </div>
                      </td>
                      <td className={`${tdCls} tabular whitespace-nowrap text-right`}>
                        {cantidad(d.enviado)} {nombreUnidad(d.enviado, d.unidad)}
                      </td>
                      <td className={`${tdCls} tabular whitespace-nowrap text-right`}>
                        {d.recibido == null ? <span className="text-gris-400">—</span> : cantidad(d.recibido)}
                      </td>
                      {faltante && (
                        <td className={`${tdCls} tabular whitespace-nowrap text-right ${falta > 0 ? "font-medium text-red-700" : "text-gris-400"}`}>
                          {falta > 0 ? cantidad(falta) : "—"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {faltante && admin && (
            <p className="border-t border-gris-100 px-4 py-2 text-sm text-red-700">
              No llegaron {cantidad(t.enviado - (t.recibido ?? 0))} unidades · {dinero(t.faltante_valor)} a precio de costo.
            </p>
          )}
        </Tarjeta>

        <div className="space-y-6 self-start">
          {puedeRecibir && (
            <RecibirTraspaso
              traspasoId={t.id}
              lineas={detalle.map((d) => ({ id: d.id, producto: d.producto, enviado: d.enviado, unidad: d.unidad }))}
            />
          )}
          <Tarjeta titulo="Datos">
            <dl className="grid grid-cols-2 gap-4 p-4">
              <Dato etiqueta="Sale de">{t.origen}</Dato>
              <Dato etiqueta="Va a">{t.destino}</Dato>
              <Dato etiqueta="Enviado">{fecha(t.creado_en)}</Dato>
              <Dato etiqueta="Envió">{t.enviado_por_nombre}</Dato>
              {t.recibido_en && <Dato etiqueta="Recibido">{fecha(t.recibido_en)}</Dato>}
              {t.recibido_por_nombre && <Dato etiqueta="Recibió">{t.recibido_por_nombre}</Dato>}
              <div className="col-span-2">
                <Dato etiqueta="Nota del envío">{t.nota}</Dato>
              </div>
              {t.nota_recepcion && (
                <div className="col-span-2">
                  <Dato etiqueta="Nota de la recepción">{t.nota_recepcion}</Dato>
                </div>
              )}
            </dl>
          </Tarjeta>
        </div>
      </div>
    </>
  );
}
