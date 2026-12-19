import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { anularCobro, cambiarEstadoCliente } from "@/app/actions/clientes";
import { FormCobro } from "@/components/Clientes";
import { BotonConfirmar, BotonEnviar } from "@/components/botones";
import { btnChico, btnFantasma, btnPrimario, btnSecundario, tdCls, thCls } from "@/components/estilos";
import { Aviso, Dato, Encabezado, Etiqueta, Tarjeta, Vacio } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { cajaAbierta } from "@/lib/caja";
import { etiquetaMetodo } from "@/lib/config";
import { cobrosDeCliente, comprasDeCliente, obtenerCliente, situacionCredito, ventasCredito } from "@/lib/creditos";
import { dinero, fecha } from "@/lib/format";

export const metadata: Metadata = { title: "Cliente" };

const ESTADO = {
  pagada: { tono: "verde", texto: "Pagada" },
  pendiente: { tono: "ambar", texto: "Pendiente" },
  vencida: { tono: "rojo", texto: "Vencida" },
} as const;

function Indicador({ titulo, valor, detalle, alerta }: { titulo: string; valor: string; detalle?: string; alerta?: boolean }) {
  return (
    <Tarjeta className="p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gris-500">{titulo}</p>
      <p className={`tabular mt-1 font-display text-2xl font-semibold ${alerta ? "text-red-700" : "text-gris-900"}`}>{valor}</p>
      {detalle && <p className="mt-0.5 text-xs text-gris-500">{detalle}</p>}
    </Tarjeta>
  );
}

export default async function ClientePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ guardado?: string }>;
}) {
  const yo = await exigirUsuario();
  const admin = yo.rol === "admin";
  const c = obtenerCliente(Number((await params).id));
  if (!c) notFound();
  const sp = await searchParams;
  const s = situacionCredito(c);
  const { ventas } = ventasCredito(c.id);
  const pendientes = ventas.filter((v) => v.pendiente > 0);
  const cobros = cobrosDeCliente(c.id);
  const compras = comprasDeCliente(c.id, 20);
  const hayCaja = yo.sucursalId != null && !!cajaAbierta(yo.sucursalId);

  return (
    <>
      <Encabezado
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            {c.nombre}
            {!c.activo && <Etiqueta>Desactivado</Etiqueta>}
          </span>
        }
        descripcion={c.documento ? `NIT/CI ${c.documento}` : "Sin NIT"}
        volver={{ href: "/clientes", texto: "Clientes" }}
        acciones={
          <>
            <Link href={`/cotizaciones/nueva?cliente=${c.id}`} className={btnSecundario}>
              Nueva cotización
            </Link>
            <Link href={`/ventas/nueva?cliente=${c.id}`} className={btnSecundario}>
              Nueva venta
            </Link>
            <Link href={`/clientes/${c.id}/editar`} className={btnPrimario}>
              Editar
            </Link>
            {admin && (
              <form action={cambiarEstadoCliente}>
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="activo" value={c.activo ? "0" : "1"} />
                <BotonEnviar className={btnFantasma} textoCargando="…">
                  {c.activo ? "Desactivar" : "Activar"}
                </BotonEnviar>
              </form>
            )}
          </>
        }
      />

      {sp.guardado && (
        <div className="mb-4">
          <Aviso tipo="ok">Cliente guardado.</Aviso>
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Indicador
          titulo={s.saldo < 0 ? "Saldo a favor" : "Debe"}
          valor={dinero(Math.abs(s.saldo))}
          detalle={`${s.ventasPendientes} ${s.ventasPendientes === 1 ? "venta pendiente" : "ventas pendientes"}`}
        />
        <Indicador titulo="Vencido" valor={dinero(s.vencido)} detalle="Pasó la fecha límite" alerta={s.vencido > 0} />
        <Indicador
          titulo="Crédito"
          valor={c.credito ? (s.disponible != null ? dinero(Math.max(0, s.disponible)) : "Sin límite") : "Contado"}
          detalle={
            c.credito
              ? `${s.disponible != null ? `disponible de ${dinero(c.limite_credito ?? 0)} · ` : ""}${c.dias_credito} días de plazo`
              : "No compra a crédito"
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Tarjeta titulo="Estado de cuenta · ventas a crédito" className="overflow-hidden">
            {ventas.length === 0 ? (
              <Vacio titulo="Sin ventas a crédito" texto="Las ventas a crédito de este cliente aparecerán aquí." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th className={thCls}>Venta</th>
                      <th className={thCls}>Vence</th>
                      <th className={`${thCls} text-right`}>Total</th>
                      <th className={`${thCls} text-right`}>Pagado</th>
                      <th className={`${thCls} text-right`}>Pendiente</th>
                      <th className={thCls}>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...ventas].reverse().map((v) => (
                      <tr key={v.id}>
                        <td className={tdCls}>
                          <Link href={`/ventas/${v.id}`} className="font-medium text-acento-700 hover:underline">
                            #{v.id}
                          </Link>
                          <div className="text-xs text-gris-500">{fecha(v.creado_en, false)}</div>
                        </td>
                        <td className={`${tdCls} whitespace-nowrap`}>
                          {v.vence_en ? fecha(v.vence_en, false) : "—"}
                          {v.dias_vencida > 0 && <div className="text-xs text-red-700">hace {v.dias_vencida} días</div>}
                        </td>
                        <td className={`${tdCls} tabular text-right`}>
                          {dinero(v.neto)}
                          {v.devuelto > 0 && <div className="text-xs text-gris-500">devuelto {dinero(v.devuelto)}</div>}
                        </td>
                        <td className={`${tdCls} tabular text-right text-gris-600`}>{dinero(v.pagado)}</td>
                        <td className={`${tdCls} tabular text-right font-medium`}>{v.pendiente ? dinero(v.pendiente) : "—"}</td>
                        <td className={tdCls}>
                          <Etiqueta tono={ESTADO[v.estado].tono}>{ESTADO[v.estado].texto}</Etiqueta>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Tarjeta>

          <Tarjeta titulo="Cobros" className="overflow-hidden">
            {cobros.length === 0 ? (
              <Vacio titulo="Sin cobros registrados" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th className={thCls}>Fecha</th>
                      <th className={thCls}>Forma de pago</th>
                      <th className={`${thCls} text-right`}>Monto</th>
                      {admin && <th className={thCls}></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {cobros.map((x) => (
                      <tr key={x.id} className={x.estado === "anulado" ? "text-gris-400 line-through" : ""}>
                        <td className={`${tdCls} whitespace-nowrap`}>
                          {fecha(x.creado_en)}
                          {x.usuario && <div className="text-xs text-gris-500 no-underline">por {x.usuario}</div>}
                        </td>
                        <td className={tdCls}>
                          {etiquetaMetodo(x.metodo_pago)}
                          {x.nota && <div className="text-xs text-gris-500">{x.nota}</div>}
                        </td>
                        <td className={`${tdCls} tabular text-right font-medium`}>{dinero(x.monto)}</td>
                        {admin && (
                          <td className={`${tdCls} text-right`}>
                            {x.estado === "vigente" ? (
                              <form action={anularCobro}>
                                <input type="hidden" name="id" value={x.id} />
                                <BotonConfirmar
                                  className={`${btnFantasma} ${btnChico}`}
                                  mensaje={`¿Anular el cobro de ${dinero(x.monto)}? La deuda del cliente vuelve a aumentar en ese monto.`}
                                >
                                  Anular
                                </BotonConfirmar>
                              </form>
                            ) : (
                              <Etiqueta>Anulado</Etiqueta>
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

          <Tarjeta titulo="Últimas compras" className="overflow-hidden">
            {compras.length === 0 ? (
              <Vacio titulo="Todavía no compró" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <tbody>
                    {compras.map((v) => (
                      <tr key={v.id}>
                        <td className={tdCls}>
                          <Link href={`/ventas/${v.id}`} className="font-medium text-acento-700 hover:underline">
                            #{v.id}
                          </Link>
                        </td>
                        <td className={`${tdCls} whitespace-nowrap text-gris-600`}>{fecha(v.creado_en)}</td>
                        <td className={tdCls}>
                          {etiquetaMetodo(v.metodo_pago)}
                          {v.estado !== "completada" && (
                            <span className="ml-2">
                              <Etiqueta tono="rojo">Anulada</Etiqueta>
                            </span>
                          )}
                        </td>
                        <td className={`${tdCls} tabular text-right font-medium`}>{dinero(v.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Tarjeta>
        </div>

        <div className="space-y-6">
          {s.saldo > 0 && (
            <Tarjeta titulo="Registrar cobro">
              {hayCaja ? (
                <FormCobro clienteId={c.id} saldo={s.saldo} />
              ) : (
                <div className="space-y-3 p-4 text-sm text-gris-600">
                  <p>El dinero de un cobro entra a la caja, así que hay que abrirla primero.</p>
                  <Link href="/caja" className={btnPrimario}>
                    Ir a Caja
                  </Link>
                </div>
              )}
              {pendientes.length > 0 && (
                <p className="border-t border-gris-100 px-4 py-3 text-xs text-gris-500">
                  Los pagos se aplican primero a la venta más antigua (#{pendientes[0].id}).
                </p>
              )}
            </Tarjeta>
          )}
          <Tarjeta titulo="Datos">
            <dl className="grid grid-cols-2 gap-4 p-4">
              <Dato etiqueta="Contacto">{c.contacto}</Dato>
              <Dato etiqueta="Teléfono">{c.telefono}</Dato>
              <div className="col-span-2">
                <Dato etiqueta="Correo">{c.email}</Dato>
              </div>
              <div className="col-span-2">
                <Dato etiqueta="Dirección">{c.direccion}</Dato>
              </div>
              <div className="col-span-2">
                <Dato etiqueta="Notas">{c.notas && <span className="whitespace-pre-line">{c.notas}</span>}</Dato>
              </div>
              <Dato etiqueta="Cliente desde">{fecha(c.creado_en, false)}</Dato>
            </dl>
          </Tarjeta>
        </div>
      </div>
    </>
  );
}
