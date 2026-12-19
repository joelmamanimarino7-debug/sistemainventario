import "server-only";
import { headers } from "next/headers";
import { db } from "./db";

// Protección del inicio de sesión cuando el sistema se abre desde internet (Cloudflare Tunnel).
// Cuenta las contraseñas equivocadas que llegan desde internet, por usuario y por dirección IP, y si
// son demasiadas bloquea ese usuario (solo desde internet) o esa IP por un rato. Dentro del negocio no
// se bloquea a nadie. Se guarda en la base para que un reinicio no lo borre.

const MAX_POR_USUARIO = 5; // contraseñas mal seguidas para un mismo usuario
const MAX_POR_IP = 20; // contraseñas mal desde una misma conexión (prueba muchos usuarios)
const MINUTOS_BLOQUEO = 15;
const EN_SERVIDOR = process.env.EN_SERVIDOR === "1";

/** Datos de la petición: IP real del visitante, si llegó desde internet (por el túnel) y si es https. */
export async function origenPeticion(): Promise<{ ip: string; remoto: boolean; https: boolean }> {
  const h = await headers();
  const cf = h.get("cf-connecting-ip");
  const reenviada = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  // Cloudflare agrega cf-connecting-ip / cf-ray a todo lo que pasa por el túnel. En un servidor de
  // internet (EN_SERVIDOR=1, ver docs/servidor-oracle.md) todo llega desde afuera.
  const remoto = EN_SERVIDOR || !!(cf || h.get("cf-ray"));
  const ip = cf ?? reenviada ?? h.get("x-real-ip") ?? "local";
  return {
    ip,
    remoto,
    https: h.get("x-forwarded-proto") === "https" || (h.get("cf-visitor") ?? "").includes('"https"'),
  };
}

function minutosRestantes(claves: string[]): number {
  let max = 0;
  for (const c of claves) {
    const f = db
      .prepare(
        `SELECT CAST((julianday(bloqueado_hasta) - julianday('now','localtime')) * 1440 AS REAL) AS min
         FROM intentos_acceso WHERE clave = ? AND bloqueado_hasta > datetime('now','localtime')`,
      )
      .get(c) as { min: number } | undefined;
    if (f) max = Math.max(max, Math.ceil(f.min));
  }
  return max;
}

const claves = (usuario: string, ip: string) => [`u:${usuario.toLowerCase()}`, `ip:${ip}`];

/** Si el usuario o la IP están bloqueados, devuelve el mensaje para mostrar; si no, null. */
export function bloqueoActivo(usuario: string, ip: string): string | null {
  const min = minutosRestantes(claves(usuario, ip));
  if (!min) return null;
  return `Demasiados intentos con contraseña equivocada. Espera ${min} ${min === 1 ? "minuto" : "minutos"} y vuelve a intentar.`;
}

/** Anota una contraseña equivocada. Devuelve el mensaje de bloqueo si con esta se pasó del límite. */
export function registrarFallo(usuario: string, ip: string): string | null {
  const [cu, cip] = claves(usuario, ip);
  const sumar = db.prepare(
    `INSERT INTO intentos_acceso (clave, fallos) VALUES (?, 1)
     ON CONFLICT(clave) DO UPDATE SET
       -- Si el bloqueo anterior ya pasó, se empieza a contar de nuevo.
       fallos = CASE WHEN bloqueado_hasta IS NOT NULL AND bloqueado_hasta <= datetime('now','localtime') THEN 1 ELSE fallos + 1 END,
       bloqueado_hasta = CASE WHEN bloqueado_hasta <= datetime('now','localtime') THEN NULL ELSE bloqueado_hasta END,
       actualizado_en = datetime('now','localtime')`,
  );
  const bloquear = db.prepare(
    `UPDATE intentos_acceso SET bloqueado_hasta = datetime('now','localtime','+${MINUTOS_BLOQUEO} minutes')
     WHERE clave = ? AND fallos >= ? AND bloqueado_hasta IS NULL`,
  );
  db.transaction(() => {
    sumar.run(cu);
    bloquear.run(cu, MAX_POR_USUARIO);
    sumar.run(cip);
    bloquear.run(cip, MAX_POR_IP);
    // Limpieza: lo que no se movió en un día ya no sirve.
    db.prepare("DELETE FROM intentos_acceso WHERE actualizado_en < datetime('now','localtime','-1 day')").run();
  })();
  return bloqueoActivo(usuario, ip);
}

/** Al entrar bien, se olvidan los fallos de ese usuario (los de la IP se mantienen). */
export function limpiarFallos(usuario: string) {
  db.prepare("DELETE FROM intentos_acceso WHERE clave = ?").run(`u:${usuario.toLowerCase()}`);
}
