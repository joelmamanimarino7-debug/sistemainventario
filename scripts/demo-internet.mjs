// Publica una versión de PRUEBA del sistema en internet por unos días, sin servidor ni cuenta:
// arranca la app sobre una base de demostración y la abre con un túnel temporal de Cloudflare
// (link https al azar *.trycloudflare.com). Al llegar la fecha límite apaga todo solo.
//
//   node scripts/demo-internet.mjs --db data/farmacia/inventario.db --hasta "2026-12-20 23:59" \
//        --cloudflared data/farmacia/cf/cloudflared [--puerto 3020]
//
// - Usa la versión compilada (npm run build): no recompilar mientras la demo está publicada.
// - MODO_DEMO=1: oculta y bloquea los respaldos para quien entra por internet.
// - Mientras corre, la Mac no se duerme (caffeinate). Tiene que seguir encendida y con internet.
// - El link queda en LINK.txt junto a la base. Si el túnel se cae, se vuelve a abrir (con otro link).

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, v, i, a) => (v.startsWith("--") ? [...acc, [v.slice(2), a[i + 1]]] : acc), []),
);
const DB = path.resolve(args.db ?? "data/farmacia/inventario.db");
const PUERTO = Number(args.puerto ?? 3020);
const CLOUDFLARED = path.resolve(args.cloudflared ?? "data/farmacia/cf/cloudflared");
const HASTA = new Date((args.hasta ?? "").replace(" ", "T"));
const ARCHIVO_LINK = path.join(path.dirname(DB), "LINK.txt");

if (!fs.existsSync(DB)) throw new Error(`No existe la base ${DB}`);
if (!fs.existsSync(CLOUDFLARED)) throw new Error(`No existe cloudflared en ${CLOUDFLARED}`);
if (Number.isNaN(HASTA.getTime()) || HASTA <= new Date()) throw new Error('Indica --hasta "AAAA-MM-DD HH:MM" en el futuro');

const hora = () => new Date().toLocaleString("es-BO");
const log = (...m) => console.log(`[${hora()}]`, ...m);
const hijos = new Set();
let apagando = false;

function lanzar(cmd, argumentos, opciones = {}) {
  const p = spawn(cmd, argumentos, { stdio: ["ignore", "pipe", "pipe"], ...opciones });
  hijos.add(p);
  p.on("exit", () => hijos.delete(p));
  return p;
}

// 1. La aplicación (versión compilada) sobre la base de demostración.
const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const app = lanzar(process.execPath, [nextBin, "start", "-p", String(PUERTO)], {
  env: { ...process.env, INVENTARIO_DB: DB, MODO_DEMO: "1", DOMINIO_REMOTO: "*.trycloudflare.com", PORT: String(PUERTO) },
});
app.stdout.on("data", (d) => process.stdout.write(d));
app.stderr.on("data", (d) => process.stderr.write(d));
app.on("exit", (c) => {
  if (!apagando) {
    log(`La aplicación se detuvo (código ${c}). Apagando la demo.`);
    apagar(1);
  }
});

// 2. El túnel de Cloudflare. Si se cae, se vuelve a abrir.
function abrirTunel() {
  const t = lanzar(CLOUDFLARED, ["tunnel", "--no-autoupdate", "--url", `http://localhost:${PUERTO}`]);
  const leer = (d) => {
    const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (m) {
      const texto = `${m[0]}\n\nVersión de prueba publicada el ${hora()}.\nSe apaga sola el ${HASTA.toLocaleString("es-BO")}.\n`;
      fs.writeFileSync(ARCHIVO_LINK, texto);
      log(`🌐 Link de la demo: ${m[0]}  (guardado en ${path.relative(process.cwd(), ARCHIVO_LINK)})`);
    }
  };
  t.stdout.on("data", leer);
  t.stderr.on("data", leer);
  t.on("exit", (c) => {
    if (apagando) return;
    log(`El túnel se cerró (código ${c}). Se vuelve a abrir en 10 segundos (el link cambiará).`);
    setTimeout(() => !apagando && abrirTunel(), 10_000);
  });
}
setTimeout(abrirTunel, 3000);

// 3. Que la Mac no se duerma mientras la demo está publicada (solo enchufada).
if (process.platform === "darwin") lanzar("caffeinate", ["-ims", "-w", String(process.pid)]);

// 4. Apagado automático a la hora indicada.
function apagar(codigo = 0) {
  if (apagando) return;
  apagando = true;
  log("Apagando la demo…");
  for (const h of hijos) h.kill("SIGTERM");
  try {
    fs.writeFileSync(ARCHIVO_LINK, `Demo apagada el ${hora()}.\n`);
  } catch {
    /* sin archivo */
  }
  setTimeout(() => process.exit(codigo), 1500);
}
const espera = HASTA.getTime() - Date.now();
setTimeout(() => {
  log("Llegó la fecha límite.");
  apagar(0);
}, espera);
log(`Demo hasta el ${HASTA.toLocaleString("es-BO")} (${Math.round(espera / 3_600_000)} horas). Ctrl-C para apagarla antes.`);
process.on("SIGINT", () => apagar(0));
process.on("SIGTERM", () => apagar(0));
