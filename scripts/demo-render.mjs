// Arranque de la DEMO en Render (o cualquier servicio parecido con disco temporal).
// Render borra el disco en cada reinicio: si la base no tiene productos, carga la distribuidora
// farmacéutica de ejemplo con los usuarios «admin» y «vendedor» (contraseñas de DEMO_CLAVE_ADMIN y
// DEMO_CLAVE_VENDEDOR) y luego arranca el sistema. Así cada reinicio deja la demo limpia.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const DB = process.env.INVENTARIO_DB ?? path.join(process.cwd(), "data", "inventario.db");
const env = {
  ...process.env,
  INVENTARIO_DB: DB,
  MODO_DEMO: process.env.MODO_DEMO ?? "1",
  EN_SERVIDOR: process.env.EN_SERVIDOR ?? "1",
  // Render da la dirección pública del servicio; los formularios la aceptan.
  DOMINIO_REMOTO: process.env.DOMINIO_REMOTO ?? process.env.RENDER_EXTERNAL_HOSTNAME ?? "",
};

if (!process.env.DEMO_CLAVE_ADMIN || !process.env.DEMO_CLAVE_VENDEDOR) {
  console.error("Faltan DEMO_CLAVE_ADMIN y DEMO_CLAVE_VENDEDOR (contraseñas de los usuarios de prueba).");
  process.exit(1);
}

let productos = 0;
if (fs.existsSync(DB)) {
  try {
    const db = new Database(DB, { readonly: true });
    productos = db.prepare("SELECT COUNT(*) AS n FROM productos").get().n;
    db.close();
  } catch {
    productos = 0;
  }
}
if (productos === 0) {
  console.log("Cargando la distribuidora farmacéutica de ejemplo…");
  const r = spawnSync(process.execPath, ["scripts/seed.mjs"], { env, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const puerto = process.env.PORT ?? "3000";
const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const app = spawn(process.execPath, [nextBin, "start", "-p", puerto, "-H", "0.0.0.0"], { env, stdio: "inherit" });
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => app.kill(s));
app.on("exit", (c) => process.exit(c ?? 0));
