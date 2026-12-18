import "server-only";
import { db } from "./db";

// Clientes y ventas a crédito.
// Saldo de un cliente = sus ventas a crédito (sin anular, menos devoluciones) − sus cobros vigentes.
// Los cobros se aplican a las ventas más antiguas primero; así cada venta queda pagada, pendiente o
// vencida (pasó su fecha límite, que se fija al vender según los días de crédito del cliente).

export type Cliente = {
  id: number;
  nombre: string;
  documento: string | null;
  contacto: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  credito: number; // 1 = puede comprar a crédito
  limite_credito: number | null; // centavos; null = sin límite
  dias_credito: number;
  notas: string | null;
  activo: number;
  creado_en: string;
};

export type EstadoVentaCredito = "pagada" | "pendiente" | "vencida";

export type VentaCredito = {
  id: number;
  creado_en: string;
  vence_en: string | null;
  total: number;
  devuelto: number;
  neto: number; // lo que el cliente debe por esta venta (total − devoluciones)
  pagado: number;
  pendiente: number;
  estado: EstadoVentaCredito;
  dias_vencida: number;
};

export type Cobro = {
  id: number;
  monto: number;
  metodo_pago: string;
  nota: string | null;
  estado: "vigente" | "anulado";
  creado_en: string;
  usuario: string | null;
  caja_id: number | null;
};

export type SituacionCredito = {
  saldo: number; // lo que debe (negativo = saldo a favor del cliente)
  vencido: number; // parte del saldo que ya pasó su fecha límite
  disponible: number | null; // límite − saldo; null si no tiene límite
  ventasPendientes: number;
};

/** Fecha de hoy (hora local) como 'YYYY-MM-DD'. */
export function hoyLocal() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function diasEntre(desde: string, hasta: string) {
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);
}

const SELECT_VENTAS_CREDITO = `
  SELECT v.id, v.creado_en, v.vence_en, v.total,
         (SELECT IFNULL(SUM(d.total),0) FROM devoluciones d WHERE d.venta_id = v.id) AS devuelto
  FROM ventas v
  WHERE v.cliente_id = ? AND v.metodo_pago = 'credito' AND v.estado = 'completada'
  ORDER BY v.creado_en, v.id`;

/** Ventas a crédito del cliente con lo pagado de cada una (cobros aplicados de la más antigua a la más nueva). */
export function ventasCredito(clienteId: number): { ventas: VentaCredito[]; cobrado: number } {
  const filas = db.prepare(SELECT_VENTAS_CREDITO).all(clienteId) as { id: number; creado_en: string; vence_en: string | null; total: number; devuelto: number }[];
  const cobrado = (
    db.prepare("SELECT IFNULL(SUM(monto),0) AS t FROM cobros WHERE cliente_id = ? AND estado = 'vigente'").get(clienteId) as { t: number }
  ).t;
  const hoy = hoyLocal();
  let resto = cobrado;
  const ventas = filas.map((f) => {
    const neto = Math.max(0, f.total - f.devuelto);
    const pagado = Math.min(neto, Math.max(0, resto));
    resto -= pagado;
    const pendiente = neto - pagado;
    const vence = f.vence_en ?? f.creado_en.slice(0, 10);
    const vencida = pendiente > 0 && vence < hoy;
    return {
      ...f,
      neto,
      pagado,
      pendiente,
      estado: (pendiente === 0 ? "pagada" : vencida ? "vencida" : "pendiente") as EstadoVentaCredito,
      dias_vencida: vencida ? diasEntre(vence, hoy) : 0,
    };
  });
  return { ventas, cobrado };
}

export function situacionCredito(cliente: Pick<Cliente, "id" | "limite_credito">): SituacionCredito {
  const { ventas, cobrado } = ventasCredito(cliente.id);
  const deuda = ventas.reduce((s, v) => s + v.neto, 0);
  const saldo = deuda - cobrado;
  return {
    saldo,
    vencido: ventas.filter((v) => v.estado === "vencida").reduce((s, v) => s + v.pendiente, 0),
    disponible: cliente.limite_credito == null ? null : cliente.limite_credito - Math.max(0, saldo),
    ventasPendientes: ventas.filter((v) => v.pendiente > 0).length,
  };
}

export function obtenerCliente(id: number): Cliente | undefined {
  return db.prepare("SELECT * FROM clientes WHERE id = ?").get(id) as Cliente | undefined;
}

export type ClienteConSaldo = Cliente & SituacionCredito;

export type FiltroClientes = "todos" | "deuda" | "vencidos" | "inactivos";

export function listarClientes(q?: string, filtro: FiltroClientes = "todos"): ClienteConSaldo[] {
  const where: string[] = [filtro === "inactivos" ? "activo = 0" : "activo = 1"];
  const params: unknown[] = [];
  if (q?.trim()) {
    for (const w of q.trim().split(/\s+/).slice(0, 5)) {
      where.push("(nombre LIKE ? OR IFNULL(documento,'') LIKE ? OR IFNULL(contacto,'') LIKE ? OR IFNULL(telefono,'') LIKE ?)");
      params.push(...Array(4).fill(`%${w}%`));
    }
  }
  const clientes = db.prepare(`SELECT * FROM clientes WHERE ${where.join(" AND ")} ORDER BY nombre COLLATE NOCASE`).all(...params) as Cliente[];
  const conSaldo = clientes.map((c) => ({ ...c, ...situacionCredito(c) }));
  if (filtro === "deuda") return conSaldo.filter((c) => c.saldo > 0);
  if (filtro === "vencidos") return conSaldo.filter((c) => c.vencido > 0);
  return conSaldo;
}

/** Para el buscador de clientes de Nueva venta y Cotizaciones. */
export function buscarClientes(q: string, limite = 12) {
  const texto = q.trim();
  if (!texto) return [];
  const params: unknown[] = [];
  const cond = texto
    .split(/\s+/)
    .slice(0, 5)
    .map((w) => {
      params.push(`%${w}%`, `%${w}%`);
      return "(nombre LIKE ? OR IFNULL(documento,'') LIKE ?)";
    })
    .join(" AND ");
  const clientes = db
    .prepare(`SELECT * FROM clientes WHERE activo = 1 AND ${cond} ORDER BY nombre COLLATE NOCASE LIMIT ?`)
    .all(...params, limite) as Cliente[];
  return clientes.map((c) => ({
    id: c.id,
    nombre: c.nombre,
    documento: c.documento,
    telefono: c.telefono,
    credito: c.credito,
    limite_credito: c.limite_credito,
    dias_credito: c.dias_credito,
    ...situacionCredito(c),
  }));
}

export type ClienteBusqueda = ReturnType<typeof buscarClientes>[number];

export function resumenCartera() {
  const clientes = db.prepare("SELECT * FROM clientes WHERE activo = 1").all() as Cliente[];
  let porCobrar = 0;
  let vencido = 0;
  let conDeuda = 0;
  for (const c of clientes) {
    const s = situacionCredito(c);
    if (s.saldo > 0) {
      porCobrar += s.saldo;
      conDeuda++;
    }
    vencido += s.vencido;
  }
  return { porCobrar, vencido, conDeuda };
}

export function cobrosDeCliente(clienteId: number): Cobro[] {
  return db
    .prepare(
      `SELECT c.id, c.monto, c.metodo_pago, c.nota, c.estado, c.creado_en, c.caja_id, u.nombre AS usuario
       FROM cobros c LEFT JOIN usuarios u ON u.id = c.usuario_id
       WHERE c.cliente_id = ? ORDER BY c.id DESC`,
    )
    .all(clienteId) as Cobro[];
}

export type CompraCliente = { id: number; creado_en: string; metodo_pago: string; total: number; estado: string; vence_en: string | null };

export function comprasDeCliente(clienteId: number, limite = 50): CompraCliente[] {
  return db
    .prepare(
      `SELECT id, creado_en, metodo_pago, total, estado, vence_en FROM ventas
       WHERE cliente_id = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(clienteId, limite) as CompraCliente[];
}

/** Cliente con su situación de crédito, en el formato del buscador (para precargarlo en una venta o cotización). */
export function clienteParaOperacion(id: number): ClienteBusqueda | null {
  const c = obtenerCliente(id);
  if (!c || !c.activo) return null;
  return {
    id: c.id,
    nombre: c.nombre,
    documento: c.documento,
    telefono: c.telefono,
    credito: c.credito,
    limite_credito: c.limite_credito,
    dias_credito: c.dias_credito,
    ...situacionCredito(c),
  };
}
