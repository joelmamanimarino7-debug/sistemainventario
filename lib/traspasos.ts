import "server-only";
import { db } from "./db";

// Traspasos de mercadería entre sucursales.
// en_camino: ya salió del stock del origen y todavía no entró al destino.
// recibido:  el destino confirmó cuánto llegó (lo que no llegó queda como faltante).
// anulado:   se canceló antes de recibirlo; la mercadería volvió al origen.

export type EstadoTraspaso = "en_camino" | "recibido" | "anulado";

export type Traspaso = {
  id: number;
  origen_id: number;
  origen: string;
  destino_id: number;
  destino: string;
  estado: EstadoTraspaso;
  nota: string | null;
  enviado_por_nombre: string | null;
  creado_en: string;
  recibido_por_nombre: string | null;
  recibido_en: string | null;
  nota_recepcion: string | null;
  productos: number;
  enviado: number; // unidades
  recibido: number | null; // unidades (al recibir)
  /** Valor a costo de lo que no llegó (al recibir). */
  faltante_valor: number;
};

export type TraspasoDetalle = {
  id: number;
  producto_id: number;
  producto: string;
  codigo: string;
  unidad: string;
  imagen: string | null;
  enviado: number;
  recibido: number | null;
  precio_costo: number;
};

const SELECT = `
  SELECT t.*, so.nombre AS origen, sd.nombre AS destino,
         ue.nombre AS enviado_por_nombre, ur.nombre AS recibido_por_nombre,
         (SELECT COUNT(*) FROM traspaso_detalle d WHERE d.traspaso_id = t.id) AS productos,
         (SELECT IFNULL(SUM(d.enviado),0) FROM traspaso_detalle d WHERE d.traspaso_id = t.id) AS enviado,
         (SELECT SUM(d.recibido) FROM traspaso_detalle d WHERE d.traspaso_id = t.id) AS recibido,
         (SELECT IFNULL(SUM(ROUND((d.enviado - d.recibido) * p.precio_costo)),0)
            FROM traspaso_detalle d JOIN productos p ON p.id = d.producto_id
            WHERE d.traspaso_id = t.id AND d.recibido IS NOT NULL) AS faltante_valor
  FROM traspasos t
  JOIN sucursales so ON so.id = t.origen_id
  JOIN sucursales sd ON sd.id = t.destino_id
  LEFT JOIN usuarios ue ON ue.id = t.enviado_por
  LEFT JOIN usuarios ur ON ur.id = t.recibido_por
`;

export function listarTraspasos(f: { sucursal: number | null; estado?: EstadoTraspaso; pagina?: number; porPagina?: number }) {
  const w: string[] = [];
  const params: unknown[] = [];
  if (f.sucursal != null) {
    w.push("(t.origen_id = ? OR t.destino_id = ?)");
    params.push(f.sucursal, f.sucursal);
  }
  if (f.estado) {
    w.push("t.estado = ?");
    params.push(f.estado);
  }
  const where = w.length ? `WHERE ${w.join(" AND ")}` : "";
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM traspasos t ${where}`).get(...params) as { n: number }).n;
  const porPagina = f.porPagina ?? 50;
  const pagina = Math.max(1, f.pagina ?? 1);
  const traspasos = db
    .prepare(`${SELECT} ${where} ORDER BY t.estado = 'en_camino' DESC, t.id DESC LIMIT ? OFFSET ?`)
    .all(...params, porPagina, (pagina - 1) * porPagina) as Traspaso[];
  return { traspasos, total };
}

export function obtenerTraspaso(id: number): { traspaso: Traspaso; detalle: TraspasoDetalle[] } | undefined {
  const traspaso = db.prepare(`${SELECT} WHERE t.id = ?`).get(id) as Traspaso | undefined;
  if (!traspaso) return undefined;
  const detalle = db
    .prepare(
      `SELECT d.id, d.producto_id, p.nombre AS producto, p.codigo, p.unidad, p.imagen, d.enviado, d.recibido, p.precio_costo
       FROM traspaso_detalle d JOIN productos p ON p.id = d.producto_id
       WHERE d.traspaso_id = ? ORDER BY d.id`,
    )
    .all(id) as TraspasoDetalle[];
  return { traspaso, detalle };
}

/** Traspasos que van en camino hacia una sucursal (para avisarle que tiene mercadería por recibir). */
export function pendientesDeRecibir(sucursal: number | null): number {
  const sql = "SELECT COUNT(*) AS n FROM traspasos WHERE estado = 'en_camino'";
  return (
    (sucursal == null
      ? db.prepare(sql).get()
      : db.prepare(`${sql} AND destino_id = ?`).get(sucursal)) as { n: number }
  ).n;
}
