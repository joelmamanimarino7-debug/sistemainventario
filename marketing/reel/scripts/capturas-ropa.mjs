// Capturas para el video de muestra de TIENDA DE ROPA («Moda Valentina»).
// Llena una base de PRUEBA usando la aplicación de verdad (abre caja, vende, cierra caja, crea una
// vendedora) y toma capturas en tamaño celular.
//
//   1. Base de prueba:   INVENTARIO_DB=/ruta/demo-ropa.db node scripts/seed-ropa.mjs   (en la raíz del proyecto)
//   2. App sobre ella:   INVENTARIO_DB=/ruta/demo-ropa.db npx next dev -p 3013
//   3. Capturas:         node scripts/capturas-ropa.mjs http://localhost:3013
//
// Las capturas quedan en public/pantallas-ropa/ (1170×2532, celular a 3x).

import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const BASE = process.argv[2] ?? "http://localhost:3013";
const SALIDA = path.join(import.meta.dirname, "..", "public", "pantallas-ropa");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// Usuarios de la base de prueba (solo existen en esa copia).
const ADMIN = { nombre: "Valentina Rojas", usuario: "admin", clave: "demo-ropa-2026" };
const VENDEDORA = { nombre: "Ana Quispe", usuario: "ana", clave: "demo-ropa-ana" };

fs.mkdirSync(SALIDA, { recursive: true });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const navegador = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--hide-scrollbars", "--lang=es-BO"],
});

async function nuevaPagina() {
  const ctx = await navegador.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  page.on("dialog", (d) => d.accept());
  page.setDefaultTimeout(90_000);
  return page;
}

async function ir(page, ruta) {
  await page.goto(BASE + ruta, { waitUntil: "networkidle0", timeout: 120_000 });
  // Oculta el indicador de Next.js (modo desarrollo) en las capturas.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
}

async function clicTexto(page, selector, texto) {
  await page.waitForFunction(
    (s, t) => [...document.querySelectorAll(s)].some((e) => e.textContent.trim().startsWith(t) && !e.disabled),
    {},
    selector,
    texto,
  );
  await page.evaluate(
    (s, t) => [...document.querySelectorAll(s)].find((e) => e.textContent.trim().startsWith(t) && !e.disabled).click(),
    selector,
    texto,
  );
}

async function escribir(page, selector, texto) {
  await page.waitForSelector(selector, { visible: true });
  await page.$eval(selector, (el) => {
    el.scrollIntoView({ block: "center" });
    el.focus();
    el.select?.();
  });
  await page.keyboard.press("Backspace");
  await page.type(selector, texto);
}

/** Captura de la pantalla visible. `desplazar`: texto de un título (h1/h2) o un selector CSS que debe quedar arriba. */
async function captura(page, nombre, { desplazar, selector, margen = 80 } = {}) {
  await page.evaluate(
    (t, s, m) => {
      const el = s
        ? document.querySelector(s)
        : t
          ? [...document.querySelectorAll("h2, h1")].find((e) => e.textContent.includes(t))
          : null;
      window.scrollTo(0, el ? el.getBoundingClientRect().top + window.scrollY - m : 0);
    },
    desplazar ?? null,
    selector ?? null,
    margen,
  );
  await esperar(600);
  await page.screenshot({ path: path.join(SALIDA, `${nombre}.png`) });
  console.log("  captura:", nombre);
}

/** Vende escaneando códigos (como el lector). Devuelve el número de venta. */
async function vender(page, codigos, metodo, pagaCon) {
  await ir(page, "/ventas/nueva");
  for (const c of codigos) {
    await escribir(page, 'input[role="combobox"]', c);
    await page.keyboard.press("Enter");
    await esperar(900);
  }
  await clicTexto(page, "button", metodo);
  if (pagaCon) await escribir(page, "#pago_con", pagaCon);
  await clicTexto(page, "button", "Cobrar");
  await page.waitForFunction(() => /Venta #\d+ registrada/.test(document.body.innerText));
  return Number(await page.evaluate(() => document.body.innerText.match(/Venta #(\d+) registrada/)[1]));
}

process.on("unhandledRejection", async (e) => {
  console.error("Error:", e.message);
  for (const [i, p] of (await navegador.pages()).entries()) await p.screenshot({ path: path.join(SALIDA, `_error_${i}.png`) }).catch(() => {});
  await navegador.close();
  process.exit(1);
});

// ---------- Datos ----------
const admin = await nuevaPagina();
await ir(admin, "/configurar");
await escribir(admin, "#nombre", ADMIN.nombre);
await escribir(admin, "#usuario", ADMIN.usuario);
await escribir(admin, "#clave", ADMIN.clave);
await escribir(admin, "#clave2", ADMIN.clave);
await clicTexto(admin, "button", "Crear administrador");
await admin.waitForNavigation({ waitUntil: "networkidle0" }).catch(() => {});
console.log("Administradora de prueba creada");

await ir(admin, "/caja");
await escribir(admin, "#monto_inicial", "300");
await clicTexto(admin, "button", "Abrir caja");
await admin.waitForFunction(() => document.body.innerText.includes("Caja abierta"));
await vender(admin, ["POL-M-NEG", "POL-L-BLA"], "Transferencia QR");
await vender(admin, ["JEA-30-AZU"], "Efectivo", "250");
await vender(admin, ["PLR-M-NEG", "CAM-M-BLA"], "Tarjeta");
await vender(admin, ["VES-S-ROJ"], "Efectivo", "300");
await vender(admin, ["ZAP-39-BLA", "POL-S-AZU"], "Transferencia QR");
await vender(admin, ["POL-M-BLA", "JEA-32-NEG"], "Efectivo", "300");
console.log("Ventas registradas");
await ir(admin, "/caja");
// Esperado: 300 inicial + 760 en ventas en efectivo = 1060. Se cuentan 1050 → "Faltan Bs 10,00".
await escribir(admin, 'input[aria-label="Efectivo contado"]', "1050");
await escribir(admin, "#nota_cierre", "Conteo del día");
await clicTexto(admin, "button", "Cerrar caja");
await admin.waitForFunction(() => location.pathname.startsWith("/caja/"));
await esperar(1500);
const cierre = admin.url().replace(BASE, "").split("?")[0];
console.log("Caja cerrada:", cierre);

await ir(admin, "/usuarios/nuevo");
await escribir(admin, "#nombre", VENDEDORA.nombre);
await escribir(admin, "#usuario", VENDEDORA.usuario);
await escribir(admin, "#clave", VENDEDORA.clave);
await admin.click('input[name="rol"][value="vendedor"]');
await clicTexto(admin, "button", "Crear usuario");
await admin.waitForFunction(() => location.pathname === "/usuarios");
await ir(admin, "/caja");
await escribir(admin, "#monto_inicial", "300");
await clicTexto(admin, "button", "Abrir caja");
await admin.waitForFunction(() => document.body.innerText.includes("Caja abierta"));
// Una venta en la caja nueva, para la nota de venta.
const ventaTicket = await vender(admin, ["CHA-M-CEL", "POL-M-NEG"], "Efectivo", "500");
console.log("Datos listos. Tomando capturas…");

const idPolera = await admin.evaluate(async () => {
  const r = await fetch("/api/productos/buscar?q=POL-S-NEG");
  const j = await r.json();
  return (j.productos ?? j)[0].id;
});

// ---------- Capturas (administradora) ----------
await ir(admin, "/");
await captura(admin, "inicio");
await captura(admin, "reabastecer", { desplazar: "reabastecer" });
await ir(admin, "/productos");
await captura(admin, "productos", { desplazar: "Productos" });

// Registrar una prenda nueva con todas sus tallas y colores (sin guardar).
await ir(admin, "/productos/nuevo");
await clicTexto(admin, "label", "Con tallas y colores");
await escribir(admin, "#nombre", "Polera oversize");
await clicTexto(admin, "button", "+ Ropa");
for (const c of ["+ Negro", "+ Blanco", "+ Beige"]) await clicTexto(admin, "button", c);
await escribir(admin, 'input[aria-label="Cantidad para todas"]', "4");
await clicTexto(admin, "button", "Poner en todas");
await escribir(admin, 'input[aria-label="Stock de M Negro"]', "8");
await admin.evaluate(() => document.activeElement?.blur());
await captura(admin, "nueva_prenda", { desplazar: "Tallas y colores", margen: 70 });

await ir(admin, `/productos/${idPolera}`);
await captura(admin, "prenda_tallas", { desplazar: "Tallas y colores", margen: 250 });

await ir(admin, "/etiquetas?prenda=1");
await captura(admin, "etiquetas", { selector: ".hoja-etiquetas", margen: 120 });

await ir(admin, "/ventas/nueva");
for (const c of ["POL-M-NEG", "JEA-32-AZU", "VES-M-ROJ"]) {
  await escribir(admin, 'input[role="combobox"]', c);
  await admin.keyboard.press("Enter");
  await esperar(900);
}
await admin.evaluate(() => document.activeElement?.blur());
await captura(admin, "venta_carrito");
await clicTexto(admin, "button", "Transferencia QR");
await admin.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find((e) => e.textContent.trim().startsWith("Cobrar"));
  b?.scrollIntoView({ block: "center" });
});
await esperar(600);
await admin.screenshot({ path: path.join(SALIDA, "venta_cobro.png") });
console.log("  captura: venta_cobro");

await ir(admin, `/ticket/${ventaTicket}`);
await captura(admin, "nota_venta");
await ir(admin, cierre);
await captura(admin, "cierre_caja");
await ir(admin, "/reportes");
await captura(admin, "reportes");
await ir(admin, `/productos/${idPolera}`);
await captura(admin, "producto_admin");

// ---------- Capturas (vendedora: no ve costos ni ganancias) ----------
const ana = await nuevaPagina();
await ir(ana, "/login");
await escribir(ana, "#usuario", VENDEDORA.usuario);
await escribir(ana, "#clave", VENDEDORA.clave);
await clicTexto(ana, "button", "Entrar");
await ana.waitForFunction(() => location.pathname === "/");
await ir(ana, `/productos/${idPolera}`);
await captura(ana, "producto_vendedora");

await navegador.close();
console.log("Listo:", SALIDA);
