"use client";

import { useEffect, useRef, useState } from "react";
import type { ClienteBusqueda } from "@/lib/creditos";
import { dinero } from "@/lib/format";
import { btnChico, btnFantasma, inputCls } from "./estilos";

/** Cliente de una venta o cotización: uno registrado (id) o solo un nombre escrito a mano. */
export type ClienteElegido = { id: number | null; nombre: string; info: ClienteBusqueda | null };
export const SIN_CLIENTE: ClienteElegido = { id: null, nombre: "", info: null };

export function SelectorCliente({
  valor,
  onCambiar,
  placeholder = "Buscar cliente por nombre o NIT…",
}: {
  valor: ClienteElegido;
  onCambiar: (v: ClienteElegido) => void;
  placeholder?: string;
}) {
  const [resultados, setResultados] = useState<ClienteBusqueda[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [indice, setIndice] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = valor.id ? "" : valor.nombre.trim();
    if (!q) {
      setResultados([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/clientes/buscar?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        setResultados((await r.json()) as ClienteBusqueda[]);
        setIndice(0);
        setAbierto(true);
      } catch {
        /* búsqueda cancelada */
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [valor.id, valor.nombre]);

  function elegir(c: ClienteBusqueda) {
    onCambiar({ id: c.id, nombre: c.nombre, info: c });
    setAbierto(false);
  }

  if (valor.id && valor.info) {
    const c = valor.info;
    return (
      <div className="rounded-lg border border-acento-200 bg-acento-50/60 px-3 py-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-medium text-gris-900">{c.nombre}</p>
            <p className="text-xs text-gris-500">
              {c.documento ? `NIT/CI ${c.documento}` : "Sin NIT"}
              {c.telefono ? ` · ${c.telefono}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onCambiar(SIN_CLIENTE);
              setTimeout(() => input.current?.focus(), 0);
            }}
            className={`${btnFantasma} ${btnChico}`}
          >
            Cambiar
          </button>
        </div>
        {(c.saldo !== 0 || c.credito === 1) && (
          <p className="mt-1 text-xs text-gris-600">
            {c.saldo > 0 ? `Debe ${dinero(c.saldo)}` : c.saldo < 0 ? `Saldo a favor ${dinero(-c.saldo)}` : "Sin deuda"}
            {c.vencido > 0 && <span className="font-semibold text-red-700"> · Vencido {dinero(c.vencido)}</span>}
            {c.credito === 1 && c.disponible != null && ` · Disponible ${dinero(Math.max(0, c.disponible))}`}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        ref={input}
        value={valor.nombre}
        onChange={(e) => onCambiar({ id: null, nombre: e.target.value, info: null })}
        onFocus={() => resultados.length && setAbierto(true)}
        onBlur={() => setTimeout(() => setAbierto(false), 150)}
        onKeyDown={(e) => {
          if (!abierto || !resultados.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setIndice((i) => Math.min(i + 1, resultados.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setIndice((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            elegir(resultados[indice]);
          } else if (e.key === "Escape") setAbierto(false);
        }}
        placeholder={placeholder}
        className={inputCls}
        role="combobox"
        aria-expanded={abierto}
        aria-label="Cliente"
        autoComplete="off"
      />
      {abierto && resultados.length > 0 && (
        <ul role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-gris-200 bg-papel py-1 shadow-lg">
          {resultados.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === indice}
              onMouseDown={(e) => {
                e.preventDefault();
                elegir(c);
              }}
              onMouseEnter={() => setIndice(i)}
              className={`cursor-pointer px-3 py-2 text-sm ${i === indice ? "bg-acento-50" : ""}`}
            >
              <p className="font-medium text-gris-900">{c.nombre}</p>
              <p className="text-xs text-gris-500">
                {c.documento ? `NIT/CI ${c.documento}` : "Sin NIT"}
                {c.saldo > 0 && ` · Debe ${dinero(c.saldo)}`}
                {c.vencido > 0 && <span className="text-red-700"> · Vencido</span>}
                {c.credito === 1 && <span className="text-acento-700"> · Crédito</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
