import type { Metadata } from "next";
import Link from "next/link";
import { btnPrimario, btnSecundario, inputCls, tdCls, thCls } from "@/components/estilos";
import { Encabezado, Etiqueta, Tarjeta, Vacio } from "@/components/ui";
import { exigirUsuario } from "@/lib/auth";
import { type FiltroClientes, listarClientes, resumenCartera } from "@/lib/creditos";
import { dinero } from "@/lib/format";

export const metadata: Metadata = { title: "Clientes" };

const FILTROS: { valor: FiltroClientes; texto: string }[] = [
  { valor: "todos", texto: "Todos" },
  { valor: "deuda", texto: "Con deuda" },
  { valor: "vencidos", texto: "Con deuda vencida" },
  { valor: "inactivos", texto: "Desactivados" },
];

function Indicador({ titulo, valor, detalle, alerta }: { titulo: string; valor: string; detalle?: string; alerta?: boolean }) {
  return (
    <Tarjeta className="p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gris-500">{titulo}</p>
      <p className={`tabular mt-1 font-display text-2xl font-semibold ${alerta ? "text-red-700" : "text-gris-900"}`}>{valor}</p>
      {detalle && <p className="mt-0.5 text-xs text-gris-500">{detalle}</p>}
    </Tarjeta>
  );
}

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ q?: string; filtro?: string }> }) {
  await exigirUsuario();
  const sp = await searchParams;
  const filtro = (FILTROS.some((f) => f.valor === sp.filtro) ? sp.filtro : "todos") as FiltroClientes;
  const clientes = listarClientes(sp.q, filtro);
  const cartera = resumenCartera();
  const url = (f: FiltroClientes) => `/clientes?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), filtro: f })}`;

  return (
    <>
      <Encabezado
        titulo="Clientes"
        descripcion="Clientes registrados, ventas a crédito y cobros."
        acciones={
          <Link href="/clientes/nuevo" className={btnPrimario}>
            + Nuevo cliente
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Indicador titulo="Por cobrar" valor={dinero(cartera.porCobrar)} detalle={`${cartera.conDeuda} ${cartera.conDeuda === 1 ? "cliente debe" : "clientes deben"}`} />
        <Indicador titulo="Vencido" valor={dinero(cartera.vencido)} detalle="Pasó la fecha límite de pago" alerta={cartera.vencido > 0} />
        <Indicador titulo="Clientes" valor={String(clientes.length)} detalle={FILTROS.find((f) => f.valor === filtro)?.texto} />
      </div>

      <form method="get" className="mb-3 flex flex-wrap gap-2">
        <input type="hidden" name="filtro" value={filtro} />
        <input name="q" type="search" defaultValue={sp.q} placeholder="Buscar por nombre, NIT, contacto o teléfono…" className={`${inputCls} min-w-0 flex-1`} />
        <button className={btnSecundario}>Buscar</button>
      </form>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTROS.map((f) => (
          <Link
            key={f.valor}
            href={url(f.valor)}
            className={`rounded-full px-3 py-1 text-sm ${f.valor === filtro ? "bg-acento-700 text-white" : "bg-gris-100 text-gris-700 hover:bg-gris-200"}`}
          >
            {f.texto}
          </Link>
        ))}
      </div>

      <Tarjeta className="overflow-hidden">
        {clientes.length === 0 ? (
          <Vacio
            titulo={sp.q || filtro !== "todos" ? "No hay clientes con esos filtros" : "Aún no hay clientes"}
            accion={
              <Link href="/clientes/nuevo" className={btnPrimario}>
                Registrar cliente
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className={thCls}>Cliente</th>
                  <th className={thCls}>Contacto</th>
                  <th className={thCls}>Crédito</th>
                  <th className={`${thCls} text-right`}>Debe</th>
                  <th className={`${thCls} text-right`}>Vencido</th>
                </tr>
              </thead>
              <tbody>
                {clientes.map((c) => (
                  <tr key={c.id} className="hover:bg-gris-50">
                    <td className={tdCls}>
                      <Link href={`/clientes/${c.id}`} className="font-medium text-gris-900 hover:text-acento-700">
                        {c.nombre}
                      </Link>
                      <div className="text-xs text-gris-500">{c.documento ? `NIT/CI ${c.documento}` : "Sin NIT"}</div>
                    </td>
                    <td className={`${tdCls} text-gris-600`}>
                      {c.contacto ?? "—"}
                      {c.telefono && <div className="text-xs text-gris-500">{c.telefono}</div>}
                    </td>
                    <td className={tdCls}>
                      {c.credito ? (
                        <>
                          <Etiqueta tono="acento">{c.dias_credito} días</Etiqueta>
                          <div className="mt-0.5 text-xs text-gris-500">{c.limite_credito != null ? `Límite ${dinero(c.limite_credito)}` : "Sin límite"}</div>
                        </>
                      ) : (
                        <span className="text-gris-400">Contado</span>
                      )}
                    </td>
                    <td className={`${tdCls} tabular whitespace-nowrap text-right font-medium`}>
                      {c.saldo > 0 ? dinero(c.saldo) : c.saldo < 0 ? <span className="text-oliva-700">A favor {dinero(-c.saldo)}</span> : <span className="text-gris-400">—</span>}
                    </td>
                    <td className={`${tdCls} tabular whitespace-nowrap text-right`}>
                      {c.vencido > 0 ? <span className="font-semibold text-red-700">{dinero(c.vencido)}</span> : <span className="text-gris-400">—</span>}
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
