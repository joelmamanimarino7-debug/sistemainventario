"use client";

import Link from "next/link";
import { useState } from "react";
import { agregarVariantes } from "@/app/actions/productos";
import type { Variante } from "@/lib/data/productos";
import { cantidad } from "@/lib/format";
import { compararTallas } from "@/lib/tallas";
import { btnPrimario, btnSecundario, btnChico } from "./estilos";
import { SelectorVariantes } from "./SelectorVariantes";
import { Aviso, Tarjeta } from "./ui";
import { useFormAccion } from "./useFormAccion";

const clave = (t: string | null, c: string | null) => `${t?.toLowerCase() ?? ""}|${c?.toLowerCase() ?? ""}`;

/** Tabla tallas × colores de una prenda, con el stock de cada una. */
export function TallasPrenda({
  actualId,
  grupoId,
  variantes,
  admin,
}: {
  actualId: number;
  grupoId: number;
  variantes: Variante[];
  admin: boolean;
}) {
  const activas = variantes.filter((v) => v.activo);
  const tallas = unicos(activas.map((v) => v.talla)).sort((a, b) => (a == null ? 1 : b == null ? -1 : compararTallas(a, b)));
  const colores = unicos(activas.map((v) => v.color));
  const porClave = new Map(activas.map((v) => [clave(v.talla, v.color), v]));
  const total = activas.reduce((s, v) => s + v.stock, 0);
  const [agregando, setAgregando] = useState(false);

  return (
    <Tarjeta
      titulo={`Tallas y colores · ${cantidad(total)} en stock`}
      className="mb-6 overflow-hidden"
      acciones={
        <div className="flex flex-wrap justify-end gap-1.5">
          <Link href={`/etiquetas?prenda=${grupoId}`} className={`${btnSecundario} ${btnChico}`} title="Una etiqueta por cada prenda en stock">
            ▥ Etiquetas de todas
          </Link>
          {admin && !agregando && (
            <button type="button" onClick={() => setAgregando(true)} className={`${btnSecundario} ${btnChico}`}>
              + Agregar tallas o colores
            </button>
          )}
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gris-50">
              <th className="sticky left-0 bg-gris-50 px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-gris-500">
                {colores.some(Boolean) ? "Color" : ""}
              </th>
              {tallas.map((t) => (
                <th key={t ?? "-"} className="px-2 py-2 text-center text-xs font-semibold text-gris-700">
                  {t ?? "Sin talla"}
                </th>
              ))}
              <th className="px-4 py-2 text-right text-[11px] font-semibold uppercase tracking-[0.08em] text-gris-500">Total</th>
            </tr>
          </thead>
          <tbody>
            {colores.map((c) => {
              const fila = activas.filter((v) => (v.color?.toLowerCase() ?? null) === (c?.toLowerCase() ?? null));
              return (
                <tr key={c ?? "-"} className="border-t border-gris-100">
                  <th className="sticky left-0 whitespace-nowrap bg-papel px-4 py-2 text-left font-medium text-gris-800">{c ?? "—"}</th>
                  {tallas.map((t) => {
                    const v = porClave.get(clave(t, c));
                    if (!v) return <td key={t ?? "-"} className="px-2 py-2 text-center text-gris-300">·</td>;
                    const actual = v.id === actualId;
                    const tono =
                      v.stock <= 0
                        ? "text-red-700 bg-red-50"
                        : v.stock <= v.stock_minimo
                          ? "text-amber-800 bg-amber-50"
                          : "text-gris-900 hover:bg-gris-100";
                    return (
                      <td key={t ?? "-"} className="px-1.5 py-1.5 text-center">
                        <Link
                          href={`/productos/${v.id}`}
                          title={`${v.codigo}${v.stock <= 0 ? " · agotado" : v.stock <= v.stock_minimo ? " · stock bajo" : ""}`}
                          aria-current={actual ? "page" : undefined}
                          className={`tabular block rounded-md px-2 py-1 font-medium ${tono} ${actual ? "ring-2 ring-acento-500" : ""}`}
                        >
                          {cantidad(v.stock)}
                        </Link>
                      </td>
                    );
                  })}
                  <td className="tabular px-4 py-2 text-right font-medium text-gris-700">
                    {cantidad(fila.reduce((s, v) => s + v.stock, 0))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-gris-100 px-4 py-2 text-xs text-gris-500">
        Toca un número para ver esa talla. <span className="text-red-700">Rojo</span> = agotado ·{" "}
        <span className="text-amber-800">ámbar</span> = stock bajo.
      </p>

      {admin && agregando && <FormAgregar productoId={actualId} existentes={variantes} onCerrar={() => setAgregando(false)} />}
    </Tarjeta>
  );
}

function FormAgregar({
  productoId,
  existentes,
  onCerrar,
}: {
  productoId: number;
  existentes: Variante[];
  onCerrar: () => void;
}) {
  const { estado, onSubmit, pendiente } = useFormAccion(agregarVariantes);
  const activas = existentes.filter((v) => v.activo);
  return (
    <form onSubmit={onSubmit} key={estado.ok} className="space-y-4 border-t border-gris-200 bg-gris-50/60 p-4">
      <input type="hidden" name="producto_id" value={productoId} />
      <p className="text-sm text-gris-600">
        Las nuevas tallas y colores copian el nombre, los precios, la categoría y la foto de esta prenda. Las que ya existen no se
        vuelven a crear.
      </p>
      <SelectorVariantes
        existentes={existentes}
        tallasIniciales={unicos(activas.map((v) => v.talla)).filter((t): t is string => !!t)}
        coloresIniciales={unicos(activas.map((v) => v.color)).filter((c): c is string => !!c)}
      />
      {estado.error && <Aviso tipo="error">{estado.error}</Aviso>}
      {estado.ok && <Aviso tipo="ok">{estado.ok}</Aviso>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className={btnSecundario}>
          Cerrar
        </button>
        <button type="submit" disabled={pendiente} className={btnPrimario}>
          {pendiente ? "Agregando…" : "Agregar"}
        </button>
      </div>
    </form>
  );
}

/** Valores sin repetir (sin importar mayúsculas), en el orden en que aparecen. */
function unicos(lista: (string | null)[]): (string | null)[] {
  const vistos = new Set<string>();
  const res: (string | null)[] = [];
  for (const v of lista) {
    const k = v?.toLowerCase() ?? "\0";
    if (vistos.has(k)) continue;
    vistos.add(k);
    res.push(v);
  }
  return res;
}
