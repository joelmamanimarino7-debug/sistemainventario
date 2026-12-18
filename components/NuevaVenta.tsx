"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { registrarVenta } from "@/app/actions/ventas";
import { METODOS_PAGO } from "@/lib/config";
import type { ProductoBusqueda } from "@/lib/data/productos";
import { aCentavos, cantidad, centavosAInput, dinero, nombreUnidad } from "@/lib/format";
import { BuscadorProductos, type BuscadorRef } from "./BuscadorProductos";
import { Miniatura } from "./Foto";
import { type ClienteElegido, SelectorCliente, SIN_CLIENTE } from "./SelectorCliente";
import { btnFantasma, btnPrimario, btnSecundario, inputCls, tdCls, thCls } from "./estilos";
import { Aviso, Campo, Tarjeta, Vacio } from "./ui";

type Renglon = { producto: ProductoBusqueda; cantidad: string; precio: string };

/** Venta que llega armada desde una cotización. */
export type VentaInicial = {
  cotizacionId: number;
  renglones: Renglon[];
  cliente: ClienteElegido;
  descuento: string;
  nota: string;
};

const CLAVE_AUTO = "inventario:imprimir-ticket";

export function NuevaVenta({ puedeCambiarPrecio, inicial }: { puedeCambiarPrecio: boolean; inicial?: VentaInicial }) {
  const buscador = useRef<BuscadorRef>(null);
  // Preferencia guardada en este navegador: abrir el ticket al cobrar.
  const [imprimirAuto, setImprimirAuto] = useState(false);
  useEffect(() => {
    try {
      setImprimirAuto(localStorage.getItem(CLAVE_AUTO) === "1");
    } catch {
      /* sin almacenamiento: queda desactivado */
    }
  }, []);
  function cambiarImprimirAuto(v: boolean) {
    setImprimirAuto(v);
    try {
      localStorage.setItem(CLAVE_AUTO, v ? "1" : "0");
    } catch {
      /* no pasa nada */
    }
  }
  const [renglones, setRenglones] = useState<Renglon[]>(inicial?.renglones ?? []);
  const [metodo, setMetodo] = useState<string>("efectivo");
  const [descuento, setDescuento] = useState(inicial?.descuento ?? "");
  const [pagoCon, setPagoCon] = useState("");
  const [cliente, setCliente] = useState<ClienteElegido>(inicial?.cliente ?? SIN_CLIENTE);
  const [nota, setNota] = useState(inicial?.nota ?? "");
  const [cotizacionId, setCotizacionId] = useState<number | null>(inicial?.cotizacionId || null);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<{ id: number; total: number; cambio: number | null; credito: boolean } | null>(null);
  const [pendiente, startTransition] = useTransition();

  function agregar(p: ProductoBusqueda) {
    setError(null);
    setExito(null);
    setRenglones((rs) => {
      const i = rs.findIndex((r) => r.producto.id === p.id);
      if (i >= 0) {
        const copia = [...rs];
        copia[i] = { ...copia[i], cantidad: String((Number(copia[i].cantidad) || 0) + 1) };
        return copia;
      }
      return [...rs, { producto: p, cantidad: "1", precio: centavosAInput(p.precio_venta) }];
    });
  }

  const cambiar = (i: number, campo: "cantidad" | "precio", valor: string) =>
    setRenglones((rs) => rs.map((r, j) => (j === i ? { ...r, [campo]: valor } : r)));
  const sumar = (i: number, delta: number) =>
    setRenglones((rs) =>
      rs.map((r, j) => (j === i ? { ...r, cantidad: String(Math.max(1, (Number(r.cantidad) || 0) + delta)) } : r)),
    );
  const quitar = (i: number) => setRenglones((rs) => rs.filter((_, j) => j !== i));

  const subtotal = renglones.reduce(
    (s, r) => s + Math.round((Number(r.cantidad) || 0) * (aCentavos(r.precio) ?? 0)),
    0,
  );
  const desc = Math.max(0, aCentavos(descuento) ?? 0);
  const total = Math.max(0, subtotal - desc);
  const recibido = aCentavos(pagoCon);
  const cambio = metodo === "efectivo" && recibido != null ? recibido - total : null;
  const sinStock = renglones.filter((r) => (Number(r.cantidad) || 0) > r.producto.stock);
  const aCredito = metodo === "credito";
  const info = cliente.info;
  const superaLimite = aCredito && info?.disponible != null && total > Math.max(0, info.disponible);

  function limpiar() {
    setRenglones([]);
    setDescuento("");
    setPagoCon("");
    setCliente(SIN_CLIENTE);
    setNota("");
    setMetodo("efectivo");
    setCotizacionId(null);
  }

  function cobrar() {
    setError(null);
    if (sinStock.length) {
      setError(`No hay stock suficiente de: ${sinStock.map((r) => r.producto.nombre).join(", ")}.`);
      return;
    }
    if (desc > subtotal) {
      setError("El descuento no puede ser mayor que el subtotal.");
      return;
    }
    if (cambio != null && cambio < 0) {
      setError("El efectivo recibido es menor que el total.");
      return;
    }
    if (aCredito) {
      if (!cliente.id || !info) {
        setError("Para vender a crédito busca y elige un cliente registrado.");
        return;
      }
      if (info.credito !== 1) {
        setError(`"${info.nombre}" no tiene crédito habilitado. Un administrador puede habilitarlo en su ficha.`);
        return;
      }
      if (superaLimite) {
        setError(`Supera el límite de crédito: le quedan ${dinero(Math.max(0, info.disponible ?? 0))} disponibles.`);
        return;
      }
    }
    const datos = renglones.map((r) => ({
      productoId: r.producto.id,
      cantidad: Number(r.cantidad),
      precioUnitario: aCentavos(r.precio) ?? 0,
    }));
    if (datos.some((d) => !(d.cantidad > 0))) {
      setError("Revisa las cantidades: todas deben ser mayores a 0.");
      return;
    }
    startTransition(async () => {
      const res = await registrarVenta({
        cliente: cliente.id ? null : cliente.nombre,
        clienteId: cliente.id,
        cotizacionId,
        metodoPago: metodo,
        descuento: desc,
        pagoCon: metodo === "efectivo" ? recibido : null,
        nota,
        renglones: datos,
      });
      if (res.ok) {
        setExito({ id: res.id, total, cambio, credito: aCredito });
        if (imprimirAuto) window.open(`/ticket/${res.id}?imprimir=1`, "_blank", "noopener");
        limpiar();
        buscador.current?.enfocar();
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        {exito && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-oliva-600/25 bg-oliva-50 px-4 py-3">
            <div>
              <p className="font-medium text-oliva-700">
                {exito.credito ? "Venta a crédito" : "Venta"} #{exito.id} registrada por {dinero(exito.total)}
              </p>
              {exito.cambio != null && exito.cambio > 0 && (
                <p className="text-sm text-oliva-700">
                  Cambio a entregar: <span className="tabular font-semibold">{dinero(exito.cambio)}</span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`/ticket/${exito.id}?imprimir=1`} target="_blank" rel="noopener" className={btnSecundario}>
                🖨 Imprimir ticket
              </a>
              <Link href={`/ventas/${exito.id}`} className={btnSecundario}>
                Ver venta
              </Link>
            </div>
          </div>
        )}

        {cotizacionId && (
          <div className="rounded-xl border border-acento-200 bg-acento-50 px-4 py-3 text-sm text-acento-800">
            Venta de la <span className="font-semibold">cotización #{cotizacionId}</span>: revisa cantidades, elige cómo paga y cobra.
          </div>
        )}

        <BuscadorProductos ref={buscador} onElegir={agregar} precio="venta" />

        <Tarjeta className="overflow-hidden">
          {renglones.length === 0 ? (
            <Vacio titulo="Carrito vacío" texto="Busca productos arriba o escanea su código de barras para agregarlos." />
          ) : (
            <>
            {/* Celular: cada producto como tarjeta, con todo a la vista (sin deslizar la tabla) */}
            <ul className="divide-y divide-gris-100 sm:hidden">
              {renglones.map((r, i) => {
                const cant = Number(r.cantidad) || 0;
                const importe = Math.round(cant * (aCentavos(r.precio) ?? 0));
                const falta = cant > r.producto.stock;
                return (
                  <li key={r.producto.id} className={`space-y-3 p-3 ${falta ? "bg-red-50/50" : ""}`}>
                    <div className="flex items-start gap-3">
                      <Miniatura imagen={r.producto.imagen} alt="" tam={48} />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium leading-snug text-gris-900">{r.producto.nombre}</p>
                        <p className={`text-xs ${falta ? "font-medium text-red-600" : "text-gris-500"}`}>
                          <span className="font-mono">{r.producto.codigo}</span> · Disponible {cantidad(r.producto.stock)}{" "}
                          {nombreUnidad(r.producto.stock, r.producto.unidad)}
                        </p>
                      </div>
                      <button onClick={() => quitar(i)} className={`${btnFantasma} !px-2`} aria-label={`Quitar ${r.producto.nombre}`}>
                        ✕
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {puedeCambiarPrecio ? (
                        <input
                          inputMode="decimal"
                          value={r.precio}
                          onChange={(e) => cambiar(i, "precio", e.target.value)}
                          className={`${inputCls} tabular !w-[5.5rem] !px-2 text-right`}
                          aria-label={`Precio de ${r.producto.nombre}`}
                        />
                      ) : (
                        <span className="tabular w-[5.5rem] text-sm text-gris-600">{dinero(aCentavos(r.precio) ?? 0)}</span>
                      )}
                      <div className="flex items-center gap-1">
                        <button onClick={() => sumar(i, -1)} className={`${btnSecundario} !px-2`} aria-label="Restar uno">
                          −
                        </button>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={r.cantidad}
                          onChange={(e) => cambiar(i, "cantidad", e.target.value)}
                          className={`${inputCls} tabular !w-11 !px-1 text-center`}
                          aria-label={`Cantidad de ${r.producto.nombre}`}
                        />
                        <button onClick={() => sumar(i, 1)} className={`${btnSecundario} !px-2`} aria-label="Sumar uno">
                          +
                        </button>
                      </div>
                      <span className="tabular ml-auto whitespace-nowrap text-sm font-semibold">{dinero(importe)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className={thCls}>Producto</th>
                    <th className={`${thCls} w-32 text-right`}>Precio</th>
                    <th className={`${thCls} w-40 text-center`}>Cantidad</th>
                    <th className={`${thCls} text-right`}>Importe</th>
                    <th className={thCls}></th>
                  </tr>
                </thead>
                <tbody>
                  {renglones.map((r, i) => {
                    const cant = Number(r.cantidad) || 0;
                    const importe = Math.round(cant * (aCentavos(r.precio) ?? 0));
                    const falta = cant > r.producto.stock;
                    return (
                      <tr key={r.producto.id} className={falta ? "bg-red-50/50" : ""}>
                        <td className={tdCls}>
                          <div className="flex items-center gap-3">
                            <Miniatura imagen={r.producto.imagen} alt="" tam={44} />
                            <div className="min-w-0">
                              <p className="font-medium text-gris-900">{r.producto.nombre}</p>
                          <p className={`text-xs ${falta ? "font-medium text-red-600" : "text-gris-500"}`}>
                            <span className="font-mono">{r.producto.codigo}</span> · Disponible {cantidad(r.producto.stock)}{" "}
                            {nombreUnidad(r.producto.stock, r.producto.unidad)}
                          </p>
                            </div>
                          </div>
                        </td>
                        <td className={tdCls}>
                          <input
                            inputMode="decimal"
                            value={r.precio}
                            onChange={(e) => cambiar(i, "precio", e.target.value)}
                            readOnly={!puedeCambiarPrecio}
                            title={puedeCambiarPrecio ? undefined : "Solo un administrador puede cambiar el precio"}
                            className={`${inputCls} tabular min-w-20 text-right ${puedeCambiarPrecio ? "" : "!border-transparent !bg-transparent !shadow-none"}`}
                            aria-label={`Precio de ${r.producto.nombre}`}
                          />
                        </td>
                        <td className={tdCls}>
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => sumar(i, -1)} className={`${btnSecundario} !px-2.5`} aria-label="Restar uno">
                              −
                            </button>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={r.cantidad}
                              onChange={(e) => cambiar(i, "cantidad", e.target.value)}
                              className={`${inputCls} tabular !w-16 min-w-14 text-center`}
                              aria-label={`Cantidad de ${r.producto.nombre}`}
                            />
                            <button onClick={() => sumar(i, 1)} className={`${btnSecundario} !px-2.5`} aria-label="Sumar uno">
                              +
                            </button>
                          </div>
                        </td>
                        <td className={`${tdCls} tabular whitespace-nowrap text-right font-medium`}>{dinero(importe)}</td>
                        <td className={`${tdCls} text-right`}>
                          <button onClick={() => quitar(i)} className={btnFantasma} aria-label={`Quitar ${r.producto.nombre}`}>
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </Tarjeta>
      </div>

      <Tarjeta titulo="Cobro" className="self-start xl:sticky xl:top-6">
        <div className="space-y-4 p-4">
          <div className="space-y-1 text-sm">
            <div className="flex justify-between text-gris-600">
              <span>Subtotal</span>
              <span className="tabular">{dinero(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-gris-600">
              <label htmlFor="descuento">Descuento</label>
              <input
                id="descuento"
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

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-gris-700">Método de pago</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {METODOS_PAGO.map((m) => (
                <button
                  key={m.valor}
                  type="button"
                  onClick={() => setMetodo(m.valor)}
                  aria-pressed={metodo === m.valor}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium ${m.valor === "credito" ? "col-span-2" : ""} ${
                    metodo === m.valor
                      ? "border-acento-700 bg-acento-50 text-acento-800"
                      : "border-gris-200 text-gris-600 hover:bg-gris-50"
                  }`}
                >
                  {m.etiqueta}
                </button>
              ))}
            </div>
          </fieldset>

          <Campo label="Cliente" ayuda={aCredito ? "Obligatorio para vender a crédito." : "Opcional. Busca uno registrado o escribe el nombre."}>
            <SelectorCliente valor={cliente} onCambiar={setCliente} />
          </Campo>

          {aCredito && info && (
            <div className="space-y-1.5">
              {info.credito !== 1 && <Aviso tipo="error">Este cliente no tiene crédito habilitado.</Aviso>}
              {info.vencido > 0 && (
                <Aviso tipo="error">Tiene {dinero(info.vencido)} vencidos. Conviene cobrar antes de darle más crédito.</Aviso>
              )}
              {info.credito === 1 && (
                <p className="rounded-lg bg-gris-50 px-3 py-2 text-xs text-gris-600">
                  Plazo: <span className="font-semibold">{info.dias_credito} días</span>
                  {info.disponible != null && (
                    <>
                      {" "}· Disponible:{" "}
                      <span className={`font-semibold ${superaLimite ? "text-red-700" : "text-gris-900"}`}>{dinero(Math.max(0, info.disponible))}</span>
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {metodo === "efectivo" && (
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Paga con" htmlFor="pago_con">
                <input
                  id="pago_con"
                  inputMode="decimal"
                  value={pagoCon}
                  onChange={(e) => setPagoCon(e.target.value)}
                  placeholder="0,00"
                  className={`${inputCls} tabular text-right`}
                />
              </Campo>
              <div>
                <p className="mb-1 text-sm font-medium text-gris-700">Cambio</p>
                <p
                  className={`tabular rounded-lg bg-gris-50 px-3 py-2 text-right text-sm font-semibold ${
                    cambio != null && cambio < 0 ? "text-red-600" : "text-gris-900"
                  }`}
                >
                  {cambio == null ? "—" : dinero(cambio)}
                </p>
              </div>
            </div>
          )}

          <Campo label="Nota" htmlFor="nota_venta">
            <input id="nota_venta" value={nota} onChange={(e) => setNota(e.target.value)} className={inputCls} />
          </Campo>

          <label className="flex items-center gap-2 text-sm text-gris-600">
            <input
              type="checkbox"
              checked={imprimirAuto}
              onChange={(e) => cambiarImprimirAuto(e.target.checked)}
              className="accent-acento-700"
            />
            Imprimir el ticket al cobrar
          </label>

          {error && <Aviso tipo="error">{error}</Aviso>}

          <button
            onClick={cobrar}
            disabled={pendiente || renglones.length === 0}
            className={`${btnPrimario} w-full !py-3 !text-base`}
          >
            {pendiente ? "Registrando…" : aCredito ? `Vender a crédito ${dinero(total)}` : `Cobrar ${dinero(total)}`}
          </button>
          {renglones.length > 0 && (
            <button
              onClick={() => {
                if (window.confirm("¿Vaciar el carrito?")) limpiar();
              }}
              className={`${btnFantasma} w-full`}
            >
              Cancelar venta
            </button>
          )}
        </div>
      </Tarjeta>
    </div>
  );
}
