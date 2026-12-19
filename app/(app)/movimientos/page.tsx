import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth";
import Link from "next/link";
import { btnPrimario, btnSecundario, inputCls } from "@/components/estilos";
import { Paginacion } from "@/components/Paginacion";
import { TablaMovimientos } from "@/components/TablaMovimientos";
import { Encabezado, Tarjeta, Vacio } from "@/components/ui";
import type { TipoMovimiento } from "@/lib/db";
import { listarMovimientos } from "@/lib/data/movimientos";
import { obtenerProducto } from "@/lib/data/productos";
import { etiquetaSucursal, haySucursales } from "@/lib/sucursales";

export const metadata: Metadata = { title: "Movimientos" };

type SP = { q?: string; tipo?: string; desde?: string; hasta?: string; producto?: string; pagina?: string };
const TIPOS: { valor: TipoMovimiento; texto: string }[] = [
  { valor: "entrada", texto: "Entradas" },
  { valor: "venta", texto: "Ventas" },
  { valor: "ajuste", texto: "Ajustes" },
  { valor: "devolucion", texto: "Devoluciones" },
  { valor: "traspaso", texto: "Traspasos" },
];

export default async function MovimientosPage({ searchParams }: { searchParams: Promise<SP> }) {
  const yo = await exigirUsuario();
  const admin = yo.rol === "admin";
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const tipo = TIPOS.some((t) => t.valor === sp.tipo) ? (sp.tipo as TipoMovimiento) : undefined;
  const productoId = Number(sp.producto) || undefined;
  const producto = productoId ? obtenerProducto(productoId, yo.sucursalId) : undefined;
  const sucursal = etiquetaSucursal(yo.sucursalId);
  const { movimientos, total } = listarMovimientos({
    sucursal: yo.sucursalId,
    q: sp.q,
    tipo,
    desde: sp.desde,
    hasta: sp.hasta,
    productoId,
    pagina,
  });
  const hayFiltros = !!(sp.q || tipo || sp.desde || sp.hasta || productoId);
  const filtrosUrl = new URLSearchParams(
    Object.entries({ q: sp.q, tipo, desde: sp.desde, hasta: sp.hasta, producto: productoId ? String(productoId) : undefined }).filter(
      (e): e is [string, string] => !!e[1],
    ),
  ).toString();

  return (
    <>
      <Encabezado
        titulo="Movimientos de inventario"
        descripcion={
          producto ? (
            <>
              Mostrando solo{" "}
              <Link href={`/productos/${producto.id}`} className="font-medium text-acento-700 hover:underline">
                {producto.nombre}
              </Link>
            </>
          ) : (
            `${sucursal ? `${sucursal} · ` : ""}Cada cambio de stock queda registrado aquí: entradas, ventas, ajustes, devoluciones${
              sucursal ? " y traspasos" : ""
            }.`
          )
        }
        acciones={
          admin && (
            <>
              <a href={`/api/exportar/movimientos?${filtrosUrl}`} download className={btnSecundario}>
                ⇩ Excel
              </a>
              <Link href="/ajustes/nuevo" className={btnPrimario}>
                ± Ajustar stock
              </Link>
            </>
          )
        }
      />
      <form method="get" className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_160px_160px_160px_auto]">
        {productoId && <input type="hidden" name="producto" value={productoId} />}
        {!productoId && (
          <input name="q" type="search" defaultValue={sp.q} placeholder="Buscar producto…" className={`${inputCls} sm:col-span-2 xl:col-span-1`} />
        )}
        <select name="tipo" defaultValue={tipo ?? ""} className={inputCls} aria-label="Tipo">
          <option value="">Todos los tipos</option>
          {TIPOS.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.texto}
            </option>
          ))}
        </select>
        <input type="date" name="desde" defaultValue={sp.desde} className={inputCls} aria-label="Desde" />
        <input type="date" name="hasta" defaultValue={sp.hasta} className={inputCls} aria-label="Hasta" />
        <div className="flex gap-2">
          <button className={btnSecundario}>Filtrar</button>
          {hayFiltros && (
            <Link href="/movimientos" className={btnSecundario}>
              Limpiar
            </Link>
          )}
        </div>
      </form>
      <Tarjeta className="overflow-hidden">
        {movimientos.length === 0 ? (
          <Vacio titulo={hayFiltros ? "No hay movimientos con esos filtros" : "Aún no hay movimientos"} />
        ) : (
          <>
            <TablaMovimientos movimientos={movimientos} conProducto={!productoId} conSucursal={haySucursales() && yo.sucursalId == null} />
            <Paginacion
              ruta="/movimientos"
              params={{ q: sp.q, tipo, desde: sp.desde, hasta: sp.hasta, producto: sp.producto }}
              pagina={pagina}
              total={total}
              porPagina={50}
            />
          </>
        )}
      </Tarjeta>
    </>
  );
}
