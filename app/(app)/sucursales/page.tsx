import type { Metadata } from "next";
import Link from "next/link";
import { btnPrimario, tdCls, thCls } from "@/components/estilos";
import { Aviso, Encabezado, Etiqueta, Tarjeta } from "@/components/ui";
import { exigirAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { cantidad, dinero } from "@/lib/format";
import { haySucursales, listarSucursales } from "@/lib/sucursales";

export const metadata: Metadata = { title: "Sucursales" };

export default async function SucursalesPage({ searchParams }: { searchParams: Promise<{ guardado?: string }> }) {
  await exigirAdmin();
  const sp = await searchParams;
  const sucursales = listarSucursales(true).map((s) => {
    const inv = db
      .prepare(
        `SELECT IFNULL(SUM(e.stock),0) AS unidades, IFNULL(SUM(ROUND(e.stock * p.precio_costo)),0) AS valor
         FROM existencias e JOIN productos p ON p.id = e.producto_id WHERE e.sucursal_id = ? AND p.activo = 1`,
      )
      .get(s.id) as { unidades: number; valor: number };
    const vendedores = (
      db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE sucursal_id = ? AND activo = 1 AND rol = 'vendedor'").get(s.id) as { n: number }
    ).n;
    const caja = !!db.prepare("SELECT 1 FROM cajas WHERE sucursal_id = ? AND estado = 'abierta'").get(s.id);
    return { ...s, ...inv, vendedores, caja };
  });

  return (
    <>
      <Encabezado
        titulo="Sucursales"
        descripcion="Cada sucursal tiene su stock, su caja y sus vendedores. El catálogo de productos y los precios son los mismos en todas."
        acciones={
          <Link href="/sucursales/nueva" className={btnPrimario}>
            + Nueva sucursal
          </Link>
        }
      />
      {!haySucursales() && (
        <div className="mb-4">
          <Aviso tipo="error">
            El módulo de sucursales está apagado: actívalo en Configuración → «Sucursales» para usar varias sucursales.
          </Aviso>
        </div>
      )}
      {sp.guardado && (
        <div className="mb-4">
          <Aviso tipo="ok">Sucursal guardada.</Aviso>
        </div>
      )}
      <Tarjeta className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className={thCls}>Sucursal</th>
                <th className={thCls}>Dirección</th>
                <th className={`${thCls} text-right`}>Unidades en stock</th>
                <th className={`${thCls} text-right`}>Valor a costo</th>
                <th className={`${thCls} text-right`}>Vendedores</th>
                <th className={thCls}>Caja</th>
              </tr>
            </thead>
            <tbody>
              {sucursales.map((s) => (
                <tr key={s.id} className={`hover:bg-gris-50 ${s.activo ? "" : "text-gris-400"}`}>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    <Link href={`/sucursales/${s.id}`} className="font-medium text-acento-700 hover:underline">
                      ⌂ {s.nombre}
                    </Link>
                    {s.id === 1 && <span className="ml-2 text-xs text-gris-500">principal</span>}
                    {!s.activo && (
                      <span className="ml-2">
                        <Etiqueta>Desactivada</Etiqueta>
                      </span>
                    )}
                  </td>
                  <td className={`${tdCls} text-gris-600`}>{s.direccion ?? "—"}</td>
                  <td className={`${tdCls} tabular text-right`}>{cantidad(s.unidades)}</td>
                  <td className={`${tdCls} tabular text-right`}>{dinero(s.valor)}</td>
                  <td className={`${tdCls} tabular text-right`}>{s.vendedores}</td>
                  <td className={tdCls}>{s.caja ? <Etiqueta tono="verde">Abierta</Etiqueta> : <span className="text-gris-500">Cerrada</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Tarjeta>
    </>
  );
}
