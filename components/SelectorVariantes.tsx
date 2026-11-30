"use client";

import { type KeyboardEvent, useState } from "react";
import { MAX_VARIANTES, separarLista, TALLAS_SUGERIDAS } from "@/lib/tallas";
import { btnChico, btnSecundario, inputCls } from "./estilos";

const COLORES_SUGERIDOS = ["Negro", "Blanco", "Azul", "Gris", "Rojo", "Beige", "Café", "Verde", "Rosado"];

const clave = (t: string | null, c: string | null) => `${t?.toLowerCase() ?? ""}|${c?.toLowerCase() ?? ""}`;

/**
 * Elige tallas y colores y el stock de cada combinación. Arma una tabla tallas × colores y la manda
 * al servidor en el campo oculto "variantes" (JSON).
 * `existentes`: combinaciones que la prenda ya tiene (al agregar más tallas/colores después).
 */
export function SelectorVariantes({
  existentes = [],
  tallasIniciales = [],
  coloresIniciales = [],
}: {
  existentes?: { talla: string | null; color: string | null }[];
  tallasIniciales?: string[];
  coloresIniciales?: string[];
}) {
  const [tallas, setTallas] = useState<string[]>(tallasIniciales);
  const [colores, setColores] = useState<string[]>(coloresIniciales);
  const [stock, setStock] = useState<Record<string, string>>({});
  const [todas, setTodas] = useState("");

  const ya = new Set(existentes.map((e) => clave(e.talla, e.color)));
  const filas: (string | null)[] = colores.length ? colores : [null];
  const cols: (string | null)[] = tallas.length ? tallas : [null];
  const combinaciones = filas.flatMap((c) => cols.map((t) => ({ talla: t, color: c }))).filter((v) => v.talla || v.color);
  const nuevas = combinaciones.filter((v) => !ya.has(clave(v.talla, v.color)));
  const leer = (k: string) => {
    const n = Number((stock[k] ?? "").replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const json = JSON.stringify(nuevas.map((v) => ({ ...v, stock: leer(clave(v.talla, v.color)) })));
  const totalStock = nuevas.reduce((s, v) => s + leer(clave(v.talla, v.color)), 0);

  function llenarTodas() {
    setStock(Object.fromEntries(nuevas.map((v) => [clave(v.talla, v.color), todas])));
  }

  return (
    <div className="space-y-5">
      <input type="hidden" name="variantes" value={json} />

      <div>
        <p className="mb-1 text-sm font-medium text-gris-700">Tallas</p>
        <ListaChips valores={tallas} onChange={setTallas} placeholder="Escribe una talla y presiona Enter (ej.: S, M, L o 38)" />
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-gris-500">Rápido:</span>
          {TALLAS_SUGERIDAS.map((g) => (
            <button
              key={g.titulo}
              type="button"
              onClick={() => setTallas((ts) => unir(ts, g.tallas))}
              className={`${btnSecundario} ${btnChico}`}
              title={g.tallas.join(", ")}
            >
              + {g.titulo} <span className="text-gris-400">({g.tallas[0]}–{g.tallas.at(-1)})</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1 text-sm font-medium text-gris-700">Colores</p>
        <ListaChips valores={colores} onChange={setColores} placeholder="Escribe un color y presiona Enter (opcional)" />
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-gris-500">Rápido:</span>
          {COLORES_SUGERIDOS.filter((c) => !colores.some((x) => x.toLowerCase() === c.toLowerCase())).map((c) => (
            <button key={c} type="button" onClick={() => setColores((cs) => unir(cs, [c]))} className={`${btnSecundario} ${btnChico}`}>
              + {c}
            </button>
          ))}
        </div>
      </div>

      {combinaciones.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gris-300 px-4 py-6 text-center text-sm text-gris-500">
          Agrega tallas, colores o ambos. Se armará una tabla para que escribas cuántas tienes de cada una.
        </p>
      ) : (
        <div>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <p className="text-sm font-medium text-gris-700">¿Cuántas tienes de cada una?</p>
            <div className="flex items-center gap-1.5">
              <input
                inputMode="decimal"
                value={todas}
                onChange={(e) => setTodas(e.target.value)}
                placeholder="0"
                className={`${inputCls} tabular !w-16 !py-1 text-right`}
                aria-label="Cantidad para todas"
              />
              <button type="button" onClick={llenarTodas} className={`${btnSecundario} ${btnChico} whitespace-nowrap`}>
                Poner en todas
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-gris-200">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gris-50">
                  <th className="sticky left-0 bg-gris-50 px-3 py-2 text-left text-xs font-semibold text-gris-500">
                    {colores.length ? "Color" : ""}
                  </th>
                  {cols.map((t) => (
                    <th key={t ?? "-"} className="px-2 py-2 text-center text-xs font-semibold text-gris-700">
                      {t ?? "Sin talla"}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.map((c) => (
                  <tr key={c ?? "-"} className="border-t border-gris-100">
                    <th className="sticky left-0 whitespace-nowrap bg-papel px-3 py-1.5 text-left font-medium text-gris-800">
                      {c ?? (tallas.length ? "Stock" : "")}
                    </th>
                    {cols.map((t) => {
                      const k = clave(t, c);
                      if (ya.has(k))
                        return (
                          <td key={k} className="px-2 py-1.5 text-center text-xs text-gris-400">
                            Ya existe
                          </td>
                        );
                      return (
                        <td key={k} className="px-1.5 py-1.5">
                          <input
                            inputMode="decimal"
                            value={stock[k] ?? ""}
                            onChange={(e) => setStock((s) => ({ ...s, [k]: e.target.value }))}
                            placeholder="0"
                            className={`${inputCls} tabular mx-auto !w-16 !px-2 !py-1 text-center`}
                            aria-label={`Stock de ${[t, c].filter(Boolean).join(" ")}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={`mt-2 text-xs ${nuevas.length > MAX_VARIANTES ? "text-red-600" : "text-gris-500"}`}>
            Se {nuevas.length === 1 ? "creará 1 producto" : `crearán ${nuevas.length} productos`} (uno por talla y color), cada uno con
            su propio código para la etiqueta · {totalStock} {totalStock === 1 ? "prenda" : "prendas"} en total.
            {nuevas.length > MAX_VARIANTES && ` Máximo ${MAX_VARIANTES} a la vez.`}
          </p>
        </div>
      )}
    </div>
  );
}

/** Junta dos listas sin repetir (sin importar mayúsculas). */
function unir(a: string[], b: string[]) {
  const vistos = new Set(a.map((x) => x.toLowerCase()));
  return [...a, ...b.filter((x) => !vistos.has(x.toLowerCase()))];
}

/** Campo de "chips": se escribe un valor y Enter (o coma) lo agrega; × lo quita. */
function ListaChips({
  valores,
  onChange,
  placeholder,
}: {
  valores: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
}) {
  const [texto, setTexto] = useState("");

  function agregar(t: string) {
    const nuevos = separarLista(t);
    if (nuevos.length) onChange(unir(valores, nuevos));
    setTexto("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault(); // Enter no debe enviar el formulario
      agregar(texto);
    } else if (e.key === "Backspace" && !texto && valores.length) {
      onChange(valores.slice(0, -1));
    }
  }

  return (
    <div className={`${inputCls} flex min-h-10 flex-wrap items-center gap-1.5 !py-1.5`}>
      {valores.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-md bg-acento-50 py-0.5 pl-2 pr-1 text-sm font-medium text-acento-800 ring-1 ring-inset ring-acento-600/20">
          {v}
          <button
            type="button"
            onClick={() => onChange(valores.filter((x) => x !== v))}
            className="rounded px-1 text-acento-600 hover:bg-acento-100 hover:text-acento-900"
            aria-label={`Quitar ${v}`}
          >
            ×
          </button>
        </span>
      ))}
      <input
        value={texto}
        onChange={(e) => (e.target.value.includes(",") ? agregar(e.target.value) : setTexto(e.target.value))}
        onKeyDown={onKeyDown}
        onBlur={() => texto.trim() && agregar(texto)}
        placeholder={valores.length ? "" : placeholder}
        className="min-w-32 flex-1 border-0 bg-transparent p-0.5 text-sm outline-none placeholder:text-gris-400"
      />
    </div>
  );
}
