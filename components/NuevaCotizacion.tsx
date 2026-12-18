"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { crearCotizacion } from "@/app/actions/cotizaciones";
import type { ProductoBusqueda } from "@/lib/data/productos";
import { aCentavos, cantidad, centavosAInput, dinero, nombreUnidad } from "@/lib/format";
import { BuscadorProductos, type BuscadorRef } from "./BuscadorProductos";
import { Miniatura } from "./Foto";
import { type ClienteElegido, SelectorCliente, SIN_CLIENTE } from "./SelectorCliente";
import { btnFantasma, btnPrimario, btnSecundario, inputCls } from "./estilos";
import { Aviso, Campo, Tarjeta, Vacio } from "./ui";

type Renglon = { producto: ProductoBusqueda; cantidad: string; precio: string };

export function NuevaCotizacion({ puedeCambiarPrecio, clienteInicial }: { puedeCambiarPrecio: boolean; clienteInicial?: ClienteElegido }) {
  const router = useRouter();
  const buscador = useRef<BuscadorRef>(null);
  const [renglones, setRenglones] = useState<Renglon[]>([]);
  const [cliente, setCliente] = useState<ClienteElegido>(clienteInicial ?? SIN_CLIENTE);
  const [validez, setValidez] = useState("15");
  const [descuento, setDescuento] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  function agregar(p: ProductoBusqueda) {
    setError(null);
    setRenglones((rs) => {
      const i = rs.findIndex((r) => r.producto.id === p.id);
      if (i >= 0) return rs.map((r, j) => (j === i ? { ...r, cantidad: String((Number(r.cantidad) || 0) + 1) } : r));
      return [...rs, { producto: p, cantidad: "1", precio: centavosAInput(p.precio_venta) }];
    });
  }
  const cambiar = (i: number, campo: "cantidad" | "precio", valor: string) =>
    setRenglones((rs) => rs.map((r, j) => (j === i ? { ...r, [campo]: valor } : r)));
  const quitar = (i: number) => setRenglones((rs) => rs.filter((_, j) => j !== i));

  const subtotal = renglones.reduce((s, r) => s + Math.round((Number(r.cantidad) || 0) * (aCentavos(r.precio) ?? 0)), 0);
  const desc = Math.max(0, aCentavos(descuento) ?? 0);
  const total = Math.max(0, subtotal - desc);
  const faltaStock = renglones.filter((r) => (Number(r.cantidad) || 0) > r.producto.stock);

  function guardar() {
    setError(null);
    if (!cliente.id && !cliente.nombre.trim()) {
      setError("Indica para quién es la cotización: busca un cliente o escribe su nombre.");
      return;
    }
    if (desc > subtotal) {
      setError("El descuento no puede ser mayor que el subtotal.");
      return;
    }
    const datos = renglones.map((r) => ({ productoId: r.producto.id, cantidad: Number(r.cantidad), precioUnitario: aCentavos(r.precio) ?? 0 }));
    if (datos.some((d) => !(d.cantidad > 0))) {
      setError("Revisa las cantidades: todas deben ser mayores a 0.");
      return;
    }
    startTransition(async () => {
      const res = await crearCotizacion({
        clienteId: cliente.id,
        clienteNombre: cliente.id ? null : cliente.nombre,
        validezDias: Number(validez) || 15,
        descuento: desc,
        nota,
        renglones: datos,
      });
      if (res.ok) router.push(`/cotizaciones/${res.id}?nueva=1`);
      else setError(res.error);
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <BuscadorProductos ref={buscador} onElegir={agregar} precio="venta" />
        <Tarjeta className="overflow-hidden">
          {renglones.length === 0 ? (
            <Vacio titulo="Sin productos" texto="Busca productos arriba para agregarlos a la cotización." />
          ) : (
            <ul className="divide-y divide-gris-100">
              {renglones.map((r, i) => {
                const cant = Number(r.cantidad) || 0;
                const importe = Math.round(cant * (aCentavos(r.precio) ?? 0));
                const falta = cant > r.producto.stock;
                return (
                  <li key={r.producto.id} className="flex flex-wrap items-center gap-3 p-3">
                    <Miniatura imagen={r.producto.imagen} alt="" tam={44} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-snug text-gris-900">{r.producto.nombre}</p>
                      <p className={`text-xs ${falta ? "font-medium text-amber-700" : "text-gris-500"}`}>
                        <span className="font-mono">{r.producto.codigo}</span> · Stock {cantidad(r.producto.stock)}{" "}
                        {nombreUnidad(r.producto.stock, r.producto.unidad)}
                        {falta && " · no alcanza el stock actual"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={r.cantidad}
                        onChange={(e) => cambiar(i, "cantidad", e.target.value)}
                        className={`${inputCls} tabular !w-16 !px-1 text-center`}
                        aria-label={`Cantidad de ${r.producto.nombre}`}
                      />
                      <span className="text-xs text-gris-400">×</span>
                      {puedeCambiarPrecio ? (
                        <input
                          inputMode="decimal"
                          value={r.precio}
                          onChange={(e) => cambiar(i, "precio", e.target.value)}
                          className={`${inputCls} tabular !w-24 !px-2 text-right`}
                          aria-label={`Precio de ${r.producto.nombre}`}
                        />
                      ) : (
                        <span className="tabular w-24 text-right text-sm text-gris-600">{dinero(aCentavos(r.precio) ?? 0)}</span>
                      )}
                      <span className="tabular w-28 text-right text-sm font-semibold">{dinero(importe)}</span>
                      <button onClick={() => quitar(i)} className={`${btnFantasma} !px-2`} aria-label={`Quitar ${r.producto.nombre}`}>
                        ✕
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Tarjeta>
      </div>

      <Tarjeta titulo="Cotización" className="self-start xl:sticky xl:top-6">
        <div className="space-y-4 p-4">
          <Campo label="Cliente" ayuda="Busca uno registrado o escribe el nombre.">
            <SelectorCliente valor={cliente} onCambiar={setCliente} />
          </Campo>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between text-gris-600">
              <span>Subtotal</span>
              <span className="tabular">{dinero(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-gris-600">
              <label htmlFor="descuento_cot">Descuento</label>
              <input
                id="descuento_cot"
                inputMode="decimal"
                value={descuento}
                onChange={(e) => setDescuento(e.target.value)}
                placeholder="0,00"
                className={`${inputCls} tabular !w-28 !py-1 text-right`}
              />
            </div>
            <div className="flex items-baseline justify-between border-t border-gris-100 pt-3">
              <span className="font-semibold">Total</span>
              <span className="tabular font-display text-3xl font-semibold text-gris-900">{dinero(total)}</span>
            </div>
          </div>
          <Campo label="Válida por" htmlFor="validez">
            <div className="flex items-center gap-2">
              <input
                id="validez"
                type="number"
                min={1}
                max={180}
                value={validez}
                onChange={(e) => setValidez(e.target.value)}
                className={`${inputCls} tabular !w-24`}
              />
              <span className="text-sm text-gris-600">días</span>
            </div>
          </Campo>
          <Campo label="Condiciones / nota" htmlFor="nota_cot" ayuda="Aparece en la cotización impresa. Ej.: forma de pago, entrega.">
            <textarea id="nota_cot" rows={3} value={nota} onChange={(e) => setNota(e.target.value)} className={inputCls} />
          </Campo>
          {faltaStock.length > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Hay productos con más cantidad que el stock actual. Se puede cotizar igual, pero habrá que reponer antes de vender.
            </p>
          )}
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button onClick={guardar} disabled={pendiente || renglones.length === 0} className={`${btnPrimario} w-full !py-3 !text-base`}>
            {pendiente ? "Guardando…" : "Guardar cotización"}
          </button>
          {renglones.length > 0 && (
            <button
              onClick={() => {
                if (window.confirm("¿Vaciar la cotización?")) setRenglones([]);
              }}
              className={`${btnSecundario} w-full`}
            >
              Vaciar
            </button>
          )}
        </div>
      </Tarjeta>
    </div>
  );
}
