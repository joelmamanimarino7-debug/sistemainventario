"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { guardarCliente, registrarCobro } from "@/app/actions/clientes";
import { METODOS_COBRO } from "@/lib/config";
import type { Cliente } from "@/lib/creditos";
import { centavosAInput, dinero } from "@/lib/format";
import { btnPrimario, btnSecundario, inputCls } from "./estilos";
import { Aviso, Campo, Tarjeta } from "./ui";
import { useFormAccion } from "./useFormAccion";

export function ClienteForm({ cliente, esAdmin }: { cliente?: Cliente; esAdmin: boolean }) {
  const { estado, onSubmit, pendiente } = useFormAccion(guardarCliente);
  const c = cliente;
  const err = estado.campos ?? {};
  const [credito, setCredito] = useState(c?.credito === 1);

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Tarjeta titulo="Datos del cliente">
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Campo label="Nombre o razón social" htmlFor="nombre" requerido error={err.nombre} className="sm:col-span-2">
            <input id="nombre" name="nombre" defaultValue={c?.nombre} className={inputCls} required autoFocus={!c} placeholder="Ej.: Farmacia Bienestar" />
          </Campo>
          <Campo label="NIT o CI" htmlFor="documento">
            <input id="documento" name="documento" defaultValue={c?.documento ?? ""} className={inputCls} />
          </Campo>
          <Campo label="Persona de contacto" htmlFor="contacto">
            <input id="contacto" name="contacto" defaultValue={c?.contacto ?? ""} className={inputCls} />
          </Campo>
          <Campo label="Teléfono" htmlFor="telefono">
            <input id="telefono" name="telefono" type="tel" defaultValue={c?.telefono ?? ""} className={inputCls} />
          </Campo>
          <Campo label="Correo" htmlFor="email">
            <input id="email" name="email" type="email" defaultValue={c?.email ?? ""} className={inputCls} />
          </Campo>
          <Campo label="Dirección" htmlFor="direccion" className="sm:col-span-2">
            <input id="direccion" name="direccion" defaultValue={c?.direccion ?? ""} className={inputCls} />
          </Campo>
          <Campo label="Notas" htmlFor="notas" className="sm:col-span-2">
            <textarea id="notas" name="notas" rows={2} defaultValue={c?.notas ?? ""} className={inputCls} />
          </Campo>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Crédito">
        {esAdmin ? (
          <div className="space-y-4 p-5">
            <label className="flex items-start gap-2 text-sm text-gris-700">
              <input
                type="checkbox"
                name="credito"
                value="1"
                checked={credito}
                onChange={(e) => setCredito(e.target.checked)}
                className="mt-0.5 accent-acento-700"
              />
              <span>
                <span className="font-medium">Puede comprar a crédito</span>
                <span className="block text-xs text-gris-500">Paga después, dentro del plazo de días que indiques.</span>
              </span>
            </label>
            {credito && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label="Límite de crédito (Bs)" htmlFor="limite_credito" error={err.limite_credito} ayuda="Lo máximo que puede deber. Vacío = sin límite.">
                  <input
                    id="limite_credito"
                    name="limite_credito"
                    inputMode="decimal"
                    defaultValue={c?.limite_credito != null ? centavosAInput(c.limite_credito) : ""}
                    placeholder="Sin límite"
                    className={`${inputCls} tabular`}
                  />
                </Campo>
                <Campo label="Días de plazo" htmlFor="dias_credito" error={err.dias_credito} ayuda="Cada venta a crédito vence en estos días.">
                  <input
                    id="dias_credito"
                    name="dias_credito"
                    type="number"
                    min={0}
                    max={365}
                    defaultValue={c?.dias_credito ?? 30}
                    className={`${inputCls} tabular`}
                  />
                </Campo>
              </div>
            )}
          </div>
        ) : (
          <p className="p-5 text-sm text-gris-600">
            {c?.credito
              ? `Crédito habilitado: ${c.dias_credito} días${c.limite_credito != null ? `, límite ${dinero(c.limite_credito)}` : ", sin límite"}.`
              : "Sin crédito."}{" "}
            Solo un administrador puede cambiar las condiciones de crédito.
          </p>
        )}
      </Tarjeta>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {estado.error && (
          <div className="mr-auto">
            <Aviso tipo="error">{estado.error}</Aviso>
          </div>
        )}
        <Link href={c ? `/clientes/${c.id}` : "/clientes"} className={btnSecundario}>
          Cancelar
        </Link>
        <button type="submit" disabled={pendiente} className={btnPrimario}>
          {pendiente ? "Guardando…" : c ? "Guardar cambios" : "Crear cliente"}
        </button>
      </div>
    </form>
  );
}

export function FormCobro({ clienteId, saldo }: { clienteId: number; saldo: number }) {
  const { estado, onSubmit, pendiente } = useFormAccion(registrarCobro);
  const form = useRef<HTMLFormElement>(null);
  const [metodo, setMetodo] = useState("efectivo");
  useEffect(() => {
    if (estado.ok) form.current?.reset();
  }, [estado]);

  return (
    <form ref={form} onSubmit={onSubmit} className="space-y-3 p-4">
      <input type="hidden" name="cliente_id" value={clienteId} />
      <input type="hidden" name="metodo_pago" value={metodo} />
      <Campo label="Monto que paga" htmlFor="monto_cobro" error={estado.campos?.monto} ayuda={`Debe ${dinero(saldo)}.`}>
        <div className="flex gap-2">
          <input id="monto_cobro" name="monto" inputMode="decimal" placeholder="0,00" className={`${inputCls} tabular !text-lg`} required />
          <button
            type="button"
            className={btnSecundario}
            onClick={() => {
              const i = form.current?.querySelector<HTMLInputElement>("#monto_cobro");
              if (i) i.value = centavosAInput(saldo);
            }}
          >
            Todo
          </button>
        </div>
      </Campo>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-gris-700">¿Cómo pagó?</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {METODOS_COBRO.map((m) => (
            <button
              key={m.valor}
              type="button"
              onClick={() => setMetodo(m.valor)}
              aria-pressed={metodo === m.valor}
              className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                metodo === m.valor ? "border-acento-700 bg-acento-50 text-acento-800" : "border-gris-200 text-gris-600 hover:bg-gris-50"
              }`}
            >
              {m.etiqueta}
            </button>
          ))}
        </div>
      </fieldset>
      <Campo label="Nota" htmlFor="nota_cobro" ayuda="Opcional. Ej.: número de depósito o recibo.">
        <input id="nota_cobro" name="nota" maxLength={200} className={inputCls} />
      </Campo>
      {estado.error && <Aviso tipo="error">{estado.error}</Aviso>}
      {estado.ok && <Aviso tipo="ok">{estado.ok}</Aviso>}
      <button type="submit" disabled={pendiente} className={`${btnPrimario} w-full`}>
        {pendiente ? "Registrando…" : "Registrar cobro"}
      </button>
    </form>
  );
}
