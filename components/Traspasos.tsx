"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { enviarTraspaso, recibirTraspaso } from "@/app/actions/traspasos";
import type { ProductoBusqueda } from "@/lib/data/productos";
import { cantidad, nombreUnidad } from "@/lib/format";
import { BuscadorProductos } from "./BuscadorProductos";
import { Miniatura } from "./Foto";
import { btnFantasma, btnPrimario, inputCls, tdCls, thCls } from "./estilos";
import { Aviso, Campo, Tarjeta, Vacio } from "./ui";

const leer = (t: string) => {
  const n = Number(t.trim().replace(",", "."));
  return t.trim() === "" || !Number.isFinite(n) ? null : n;
};

/** Enviar mercadería de la sucursal actual a otra. */
export function NuevoTraspaso({
  origen,
  destinos,
  productoInicial,
}: {
  origen: string;
  destinos: { id: number; nombre: string }[];
  productoInicial?: ProductoBusqueda;
}) {
  const router = useRouter();
  const [renglones, setRenglones] = useState<{ producto: ProductoBusqueda; valor: string }[]>(
    productoInicial ? [{ producto: productoInicial, valor: "" }] : [],
  );
  const [destino, setDestino] = useState(destinos.length === 1 ? String(destinos[0].id) : "");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  function agregar(p: ProductoBusqueda) {
    setError(null);
    setRenglones((rs) => (rs.some((r) => r.producto.id === p.id) ? rs : [...rs, { producto: p, valor: "" }]));
  }
  const unidades = renglones.reduce((s, r) => s + (leer(r.valor) ?? 0), 0);

  function enviar() {
    setError(null);
    if (!destino) return setError("Elige a qué sucursal va la mercadería.");
    if (!renglones.length) return setError("Agrega al menos un producto.");
    const malo = renglones.find((r) => {
      const n = leer(r.valor);
      return n == null || n <= 0 || n > r.producto.stock;
    });
    if (malo) {
      return setError(
        leer(malo.valor) == null || (leer(malo.valor) ?? 0) <= 0
          ? `Escribe cuánto envías de "${malo.producto.nombre}".`
          : `De "${malo.producto.nombre}" solo hay ${cantidad(malo.producto.stock)} en ${origen}.`,
      );
    }
    startTransition(async () => {
      const res = await enviarTraspaso({
        destinoId: Number(destino),
        nota,
        renglones: renglones.map((r) => ({ productoId: r.producto.id, cantidad: leer(r.valor)! })),
      });
      if (res.ok) router.push(`/traspasos/${res.id}?enviado=1`);
      else setError(res.error);
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-4">
        <BuscadorProductos onElegir={agregar} precio="costo" />
        <Tarjeta className="overflow-hidden">
          {renglones.length === 0 ? (
            <Vacio titulo="Agrega los productos que vas a enviar" texto={`Búscalos o escanéalos. Se ve el stock de ${origen}.`} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className={thCls}>Producto</th>
                    <th className={`${thCls} text-right`}>Hay en {origen}</th>
                    <th className={`${thCls} w-32 text-right`}>Envías</th>
                    <th className={thCls}></th>
                  </tr>
                </thead>
                <tbody>
                  {renglones.map((r, i) => {
                    const n = leer(r.valor);
                    return (
                      <tr key={r.producto.id}>
                        <td className={tdCls}>
                          <div className="flex items-center gap-3">
                            <Miniatura imagen={r.producto.imagen} alt="" tam={40} />
                            <div className="min-w-0">
                              <p className="font-medium text-gris-900">{r.producto.nombre}</p>
                              <p className="font-mono text-xs text-gris-500">{r.producto.codigo}</p>
                            </div>
                          </div>
                        </td>
                        <td className={`${tdCls} tabular whitespace-nowrap text-right text-gris-600`}>
                          {cantidad(r.producto.stock)} {nombreUnidad(r.producto.stock, r.producto.unidad)}
                        </td>
                        <td className={tdCls}>
                          <input
                            inputMode="decimal"
                            value={r.valor}
                            onChange={(e) => setRenglones((rs) => rs.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))}
                            placeholder="0"
                            className={`${inputCls} tabular min-w-20 text-right`}
                            aria-label={`Cantidad que se envía de ${r.producto.nombre}`}
                          />
                          {n != null && n > r.producto.stock && <p className="mt-1 text-right text-xs text-red-600">No alcanza</p>}
                        </td>
                        <td className={`${tdCls} text-right`}>
                          <button onClick={() => setRenglones((rs) => rs.filter((_, j) => j !== i))} className={btnFantasma} aria-label="Quitar">
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Tarjeta>
      </div>

      <Tarjeta titulo="Datos del traspaso" className="self-start">
        <div className="space-y-4 p-4">
          <Campo label="Sale de">
            <div className={`${inputCls} bg-gris-50`}>⌂ {origen}</div>
          </Campo>
          <Campo label="Va a" htmlFor="destino" requerido>
            <select id="destino" value={destino} onChange={(e) => setDestino(e.target.value)} className={inputCls}>
              <option value="">Elige la sucursal…</option>
              {destinos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nombre}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="Nota" htmlFor="nota" ayuda="Opcional. Ej.: quién lo lleva.">
            <textarea id="nota" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} className={inputCls} />
          </Campo>
          <div className="flex justify-between border-t border-gris-100 pt-4 text-sm text-gris-600">
            <span>Unidades a enviar</span>
            <span className="tabular font-semibold text-gris-900">{cantidad(unidades)}</span>
          </div>
          <p className="text-xs text-gris-500">
            Sale del stock de {origen} al enviarlo y entra a la otra sucursal cuando allá confirmen que llegó.
          </p>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button onClick={enviar} disabled={pendiente || renglones.length === 0} className={`${btnPrimario} w-full !py-2.5`}>
            {pendiente ? "Enviando…" : "Enviar mercadería"}
          </button>
        </div>
      </Tarjeta>
    </div>
  );
}

/** La sucursal de destino cuenta lo que llegó y lo confirma. */
export function RecibirTraspaso({
  traspasoId,
  lineas,
}: {
  traspasoId: number;
  lineas: { id: number; producto: string; enviado: number; unidad: string }[];
}) {
  const router = useRouter();
  const [valores, setValores] = useState<Record<number, string>>(Object.fromEntries(lineas.map((l) => [l.id, String(l.enviado)])));
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const faltan = lineas.some((l) => (leer(valores[l.id] ?? "") ?? 0) < l.enviado);

  function recibir() {
    setError(null);
    const mala = lineas.find((l) => {
      const n = leer(valores[l.id] ?? "");
      return n == null || n < 0 || n > l.enviado;
    });
    if (mala) return setError(`Revisa lo recibido de "${mala.producto}" (entre 0 y ${cantidad(mala.enviado)}).`);
    if (faltan && !nota.trim()) return setError("Llegó menos de lo enviado: explica en la nota qué pasó.");
    startTransition(async () => {
      const res = await recibirTraspaso({
        traspasoId,
        nota,
        renglones: lineas.map((l) => ({ detalleId: l.id, recibido: leer(valores[l.id] ?? "")! })),
      });
      if (res.ok) router.push(`/traspasos/${traspasoId}?recibido=1`);
      else setError(res.error);
    });
  }

  return (
    <Tarjeta titulo="Recibir mercadería">
      <div className="space-y-4 p-4">
        <p className="text-sm text-gris-600">Cuenta lo que llegó. Si llegó todo, solo confirma.</p>
        <ul className="divide-y divide-gris-100 rounded-lg border border-gris-200">
          {lineas.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium text-gris-900">{l.producto}</span>
                <span className="block text-xs text-gris-500">
                  Enviado: {cantidad(l.enviado)} {nombreUnidad(l.enviado, l.unidad)}
                </span>
              </span>
              <input
                inputMode="decimal"
                value={valores[l.id] ?? ""}
                onChange={(e) => setValores((v) => ({ ...v, [l.id]: e.target.value }))}
                className={`${inputCls} tabular !w-20 text-right`}
                aria-label={`Cantidad recibida de ${l.producto}`}
              />
            </li>
          ))}
        </ul>
        <Campo label="Nota" htmlFor="nota_recepcion" ayuda={faltan ? "Obligatoria: llegó menos de lo enviado." : "Opcional."}>
          <textarea id="nota_recepcion" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} className={inputCls} />
        </Campo>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button onClick={recibir} disabled={pendiente} className={`${btnPrimario} w-full !py-2.5`}>
          {pendiente ? "Guardando…" : faltan ? "Confirmar lo que llegó" : "Confirmar: llegó todo"}
        </button>
      </div>
    </Tarjeta>
  );
}
