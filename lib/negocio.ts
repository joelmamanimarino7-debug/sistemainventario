import "server-only";
import { CONFIG } from "./config";
import { db } from "./db";

// Datos del negocio editables desde Configuración (se guardan en la tabla configuracion).

export type Negocio = {
  nombre: string;
  direccion: string;
  telefono: string;
  nit: string;
  mensajeTicket: string;
};

const CLAVES: Record<keyof Negocio, string> = {
  nombre: "nombre_negocio",
  direccion: "direccion",
  telefono: "telefono",
  nit: "nit",
  mensajeTicket: "mensaje_ticket",
};

const POR_DEFECTO: Negocio = {
  nombre: CONFIG.nombreNegocio,
  direccion: "",
  telefono: "",
  nit: "",
  mensajeTicket: "¡Gracias por su compra!",
};

export function obtenerNegocio(): Negocio {
  const filas = db.prepare("SELECT clave, valor FROM configuracion").all() as { clave: string; valor: string | null }[];
  const mapa = new Map(filas.map((f) => [f.clave, f.valor]));
  const n = { ...POR_DEFECTO };
  for (const [campo, clave] of Object.entries(CLAVES) as [keyof Negocio, string][]) {
    const v = mapa.get(clave);
    if (v != null && (v.trim() !== "" || campo !== "nombre")) n[campo] = v;
  }
  return n;
}

export function guardarNegocio(datos: Negocio) {
  const ins = db.prepare(
    "INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor",
  );
  db.transaction(() => {
    for (const [campo, clave] of Object.entries(CLAVES) as [keyof Negocio, string][]) ins.run(clave, datos[campo].trim());
  })();
}

// ---------- Módulos por tipo de negocio ----------
// Funciones que se activan solo para los negocios que las necesitan, para no llenar de opciones
// a los demás. Se guardan en la misma tabla configuracion ("1" = activo).

export type Modulos = {
  /** Tallas y colores (ropa, calzado): crear una prenda con todas sus tallas y colores de una vez. */
  tallas: boolean;
  /** Varias sucursales: stock por local, traspasos, caja y vendedores por sucursal. */
  sucursales: boolean;
  /** Lotes y fechas de vencimiento (farmacia, alimentos). */
  lotes: boolean;
};

const CLAVES_MODULOS: Record<keyof Modulos, string> = {
  tallas: "modulo_tallas",
  sucursales: "modulo_sucursales",
  lotes: "modulo_lotes",
};

export function obtenerModulos(): Modulos {
  const filas = db
    .prepare(`SELECT clave, valor FROM configuracion WHERE clave IN (${Object.values(CLAVES_MODULOS).map(() => "?").join(",")})`)
    .all(...Object.values(CLAVES_MODULOS)) as { clave: string; valor: string | null }[];
  const activos = new Set(filas.filter((f) => f.valor === "1").map((f) => f.clave));
  return {
    tallas: activos.has(CLAVES_MODULOS.tallas),
    sucursales: activos.has(CLAVES_MODULOS.sucursales),
    lotes: activos.has(CLAVES_MODULOS.lotes),
  };
}

export function guardarModulos(modulos: Modulos) {
  const ins = db.prepare(
    "INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor",
  );
  db.transaction(() => {
    for (const [campo, clave] of Object.entries(CLAVES_MODULOS) as [keyof Modulos, string][])
      ins.run(clave, modulos[campo] ? "1" : "0");
  })();
}
