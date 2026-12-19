// Carga datos de ejemplo: una distribuidora farmacéutica con medicamentos e insumos, farmacias clientes
// (algunas con crédito) y una cotización.
// Uso:  INVENTARIO_DB=data/demo.db npm run seed    → recomendado: base separada para pruebas
//       npm run seed                               → usa data/inventario.db
// Solo inserta datos si la base no tiene productos. Si la base no tiene usuarios, crea dos de prueba
// (administrador y vendedor) con contraseñas al azar que se guardan en ACCESOS.txt, junto a la base
// (no se sube a git). La tienda de tecnología de antes está en scripts/seed-tecnologia.mjs.
// Laboratorios, farmacias, precios y stock son inventados, solo para la demostración.

import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const dbPath = process.env.INVENTARIO_DB ?? path.join(process.cwd(), "data", "inventario.db");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(fs.readFileSync(path.join(process.cwd(), "lib", "schema.sql"), "utf8"));

const hay = db.prepare("SELECT COUNT(*) AS n FROM productos").get().n;
if (hay > 0) {
  console.log(`La base ${dbPath} ya tiene ${hay} productos. No se cargó nada.`);
  db.close();
  process.exit(0);
}

// ---------- Catálogos ----------
const categorias = [
  "Analgésicos y antiinflamatorios",
  "Antibióticos",
  "Gastrointestinales",
  "Cardiovasculares y diabetes",
  "Respiratorios y antialérgicos",
  "Vitaminas y suplementos",
  "Soluciones y sueros",
  "Material de curación",
  "Insumos descartables",
  "Equipos médicos",
];
// Laboratorios inventados para la demo.
const laboratorios = ["Laboratorio Andino", "FarmaVida", "Biomédica Sur", "MediPlus", "Genérico"];
const proveedores = [
  ["Importadora Médica del Sur", "Carla Mendoza", "77712345"],
  ["Laboratorio Andino (directo)", "Ventas institucionales", "22223344"],
];

// [código, nombre, categoría, laboratorio, unidad, costo, venta, stock, mínimo, ubicación, descripción]
const productos = [
  ["MED-001", "Paracetamol 500 mg · caja ×100 tabletas", 0, 0, "caja", 18, 25, 140, 30, "A-01", "Analgésico y antipirético. Presentación: caja de 10 blísteres × 10 tabletas."],
  ["MED-002", "Ibuprofeno 400 mg · caja ×100 tabletas", 0, 1, "caja", 28, 38, 85, 20, "A-01", "Antiinflamatorio no esteroideo. Caja de 10 blísteres × 10 tabletas."],
  ["MED-003", "Diclofenaco sódico 75 mg/3 ml · caja ×5 ampollas", 0, 2, "caja", 12, 18, 40, 15, "A-02", "Solución inyectable intramuscular. Venta bajo receta médica."],
  ["MED-004", "Amoxicilina 500 mg · caja ×100 cápsulas", 1, 0, "caja", 65, 85, 36, 15, "B-01", "Antibiótico de amplio espectro. Venta bajo receta médica."],
  ["MED-005", "Azitromicina 500 mg · caja ×3 tabletas", 1, 3, "caja", 14, 21, 8, 20, "B-01", "Antibiótico macrólido. Venta bajo receta médica."],
  ["MED-006", "Ciprofloxacino 500 mg · caja ×100 tabletas", 1, 1, "caja", 70, 92, 0, 10, "B-02", "Antibiótico. Venta bajo receta médica."],
  ["MED-007", "Omeprazol 20 mg · caja ×100 cápsulas", 2, 4, "caja", 45, 60, 60, 15, "C-01", "Inhibidor de la bomba de protones."],
  ["MED-008", "Sales de rehidratación oral · caja ×25 sobres", 2, 2, "caja", 30, 42, 25, 10, "C-02", "Sobres de 27,9 g para preparar 1 litro."],
  ["MED-009", "Losartán potásico 50 mg · caja ×30 tabletas", 3, 0, "caja", 22, 30, 48, 15, "D-01", "Antihipertensivo. Venta bajo receta médica."],
  ["MED-010", "Metformina 850 mg · caja ×60 tabletas", 3, 3, "caja", 20, 28, 12, 15, "D-01", "Antidiabético oral. Venta bajo receta médica."],
  ["MED-011", "Salbutamol inhalador 100 mcg · 200 dosis", 4, 1, "unidad", 28, 38, 30, 10, "E-01", "Broncodilatador en aerosol."],
  ["MED-012", "Loratadina 10 mg · caja ×100 tabletas", 4, 4, "caja", 25, 34, 44, 10, "E-02", "Antihistamínico."],
  ["MED-013", "Jarabe para la tos (dextrometorfano) · frasco 120 ml", 4, 2, "frasco", 15, 22, 52, 15, "E-03", "Antitusivo. Uso adulto."],
  ["MED-014", "Vitamina C 1 g efervescente · tubo ×10", 5, 1, "tubo", 14, 20, 70, 20, "F-01", "Suplemento vitamínico."],
  ["MED-015", "Complejo B · caja ×100 tabletas", 5, 0, "caja", 32, 45, 26, 10, "F-01", "Vitaminas B1, B6 y B12."],
  ["SOL-001", "Suero fisiológico 0,9 % · bolsa 500 ml", 6, 3, "unidad", 8, 12, 200, 50, "G-01", "Solución de cloruro de sodio para infusión."],
  ["SOL-002", "Alcohol medicinal 70 % · frasco 1 L", 6, 4, "frasco", 14, 20, 90, 25, "G-02", "Antiséptico de uso externo."],
  ["INS-001", "Jeringas descartables 5 ml · caja ×100", 8, 4, "caja", 55, 75, 30, 10, "H-01", "Con aguja 21G × 1½\". Estériles, de un solo uso."],
  ["INS-002", "Guantes de látex talla M · caja ×100", 8, 4, "caja", 45, 62, 18, 20, "H-02", "Guantes de examen, no estériles, con polvo."],
  ["INS-003", "Barbijo quirúrgico tres capas · caja ×50", 8, 4, "caja", 18, 28, 64, 20, "H-02", "Con elástico y ajuste nasal."],
  ["CUR-001", "Gasas estériles 10×10 cm · caja ×100 sobres", 7, 2, "caja", 40, 55, 22, 10, "H-03", "Gasa de algodón, sobres individuales."],
  ["EQU-001", "Termómetro digital", 9, 4, "unidad", 20, 32, 15, 5, "I-01", "Lectura en 60 segundos, con funda."],
];

// Lotes con fecha de vencimiento (días desde hoy) para los que no son equipos. Algunos ya vencidos o por
// vencer, para que se vean los avisos. [días hasta vencer, cantidad]; si no está aquí, se reparte solo.
const LOTES = {
  "MED-001": [[38, 40], [300, 100]],
  "MED-005": [[25, 8]],
  "MED-010": [[-5, 4], [200, 8]],
  "MED-013": [[-15, 6], [60, 16], [400, 30]],
  "SOL-001": [[45, 80], [500, 120]],
  "INS-002": [[75, 18]],
};
function lotesDe(codigo, stock) {
  if (LOTES[codigo]) return LOTES[codigo];
  if (stock >= 20) {
    const a = Math.round(stock * 0.4);
    return [[180, a], [420, stock - a]];
  }
  return stock > 0 ? [[300, stock]] : [];
}
function enDias(dias) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// [nombre, NIT, contacto, teléfono, dirección, crédito, límite (Bs), días]
const clientes = [
  ["Farmacia Bienestar", "4512367019", "Lucía Fernández", "71234567", "Av. América 1240", 1, 5000, 30],
  ["Farmacia La Salud", "3398451026", "Jorge Rojas", "76543210", "Calle Bolívar 455", 1, 3000, 15],
  ["Botica del Pueblo", "1023456789", "María Quispe", "70011223", "Mercado Central, puesto 12", 1, null, 30],
  ["Farmacia Vida Nueva", "5567891234", "Rodrigo Vargas", "72233445", "Av. Blanco Galindo km 3", 0, null, 30],
  ["Clínica San Gabriel (farmacia interna)", "2234567890", "Lic. Ana Torrez", "44556677", "Calle Sucre 890", 1, 10000, 45],
];

// ---------- Usuarios de prueba ----------
function hashClave(clave) {
  const sal = crypto.randomBytes(16);
  return `scrypt:${sal.toString("hex")}:${crypto.scryptSync(clave, sal, 64).toString("hex")}`;
}
function claveAlAzar() {
  const letras = "abcdefghjkmnpqrstuvwxyz";
  const parte = () => Array.from(crypto.randomBytes(4), (b) => letras[b % letras.length]).join("");
  return `${parte()}-${crypto.randomInt(1000, 9999)}-${parte()}`;
}
const crearUsuarios = db.prepare("SELECT COUNT(*) AS n FROM usuarios").get().n === 0;
// Contraseñas: al azar, o las de DEMO_CLAVE_ADMIN / DEMO_CLAVE_VENDEDOR (demo publicada en un servidor,
// donde la base se vuelve a crear en cada reinicio y las contraseñas tienen que ser siempre las mismas).
const usuarios = !crearUsuarios ? [] : [
  { nombre: "Administrador (prueba)", usuario: "admin", rol: "admin", clave: process.env.DEMO_CLAVE_ADMIN || claveAlAzar() },
  { nombre: "Vendedor (prueba)", usuario: "vendedor", rol: "vendedor", clave: process.env.DEMO_CLAVE_VENDEDOR || claveAlAzar() },
];

const id = (tabla, nombre) => db.prepare(`SELECT id FROM ${tabla} WHERE nombre = ?`).get(nombre).id;

db.transaction(() => {
  for (const n of categorias) db.prepare("INSERT INTO categorias (nombre) VALUES (?)").run(n);
  for (const n of laboratorios) db.prepare("INSERT INTO marcas (nombre) VALUES (?)").run(n);
  for (const [n, c, t] of proveedores) db.prepare("INSERT INTO proveedores (nombre, contacto, telefono) VALUES (?, ?, ?)").run(n, c, t);

  const insP = db.prepare(`INSERT INTO productos (codigo, nombre, descripcion, categoria_id, marca_id, proveedor_id, unidad,
      precio_costo, precio_venta, stock, stock_minimo, ubicacion, controla_vencimiento)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insL = db.prepare("INSERT INTO lotes (producto_id, sucursal_id, codigo, vence_en, stock) VALUES (?, 1, ?, ?, ?)");
  const insML = db.prepare("INSERT INTO movimiento_lotes (movimiento_id, lote_id, cantidad) VALUES (?, ?, ?)");
  const insM = db.prepare(`INSERT INTO movimientos (producto_id, tipo, cantidad, stock_anterior, stock_resultante, nota)
    VALUES (?, 'entrada', ?, 0, ?, 'Stock inicial')`);
  for (const [codigo, nombre, cat, lab, unidad, costo, venta, stock, minimo, ubic, desc] of productos) {
    const r = insP.run(
      codigo, nombre, desc, id("categorias", categorias[cat]), id("marcas", laboratorios[lab]),
      id("proveedores", proveedores[lab === 0 ? 1 : 0][0]), unidad,
      Math.round(costo * 100), Math.round(venta * 100), stock, minimo, ubic,
      codigo.startsWith("EQU") ? 0 : 1, // los equipos no vencen
    );
    const mov = stock > 0 ? insM.run(r.lastInsertRowid, stock, stock).lastInsertRowid : null;
    if (!codigo.startsWith("EQU")) {
      lotesDe(codigo, stock).forEach(([dias, cant], i) => {
        const fechaLote = enDias(dias);
        const nro = `${codigo.replace("-", "")}-${fechaLote.slice(2, 4)}${fechaLote.slice(5, 7)}${i + 1}`;
        const l = insL.run(r.lastInsertRowid, nro, fechaLote, cant).lastInsertRowid;
        if (mov) insML.run(mov, l, cant);
      });
    }
  }

  const insC = db.prepare(`INSERT INTO clientes (nombre, documento, contacto, telefono, direccion, credito, limite_credito, dias_credito)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const [n, nit, cont, tel, dir, cred, lim, dias] of clientes)
    insC.run(n, nit, cont, tel, dir, cred, lim == null ? null : lim * 100, dias);

  for (const u of usuarios)
    db.prepare("INSERT INTO usuarios (nombre, usuario, clave_hash, rol) VALUES (?, ?, ?, ?)").run(u.nombre, u.usuario, hashClave(u.clave), u.rol);

  const conf = db.prepare("INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor");
  conf.run("nombre_negocio", "Distribuidora Farmacéutica (demo)");
  conf.run("direccion", "Dirección de ejemplo 123");
  conf.run("telefono", "70000000");
  conf.run("mensaje_ticket", "Gracias por su compra");
  conf.run("modulo_lotes", "1");

  // Una cotización de ejemplo para la primera farmacia.
  const items = [["MED-001", 10], ["MED-004", 5], ["INS-001", 3], ["SOL-001", 24]];
  const lineas = items.map(([codigo, cant]) => {
    const p = db.prepare("SELECT id, precio_venta FROM productos WHERE codigo = ?").get(codigo);
    return { id: p.id, cant, precio: p.precio_venta, subtotal: p.precio_venta * cant };
  });
  const subtotal = lineas.reduce((s, l) => s + l.subtotal, 0);
  const admin = db.prepare("SELECT id FROM usuarios WHERE rol = 'admin' AND activo = 1 ORDER BY id LIMIT 1").get()?.id ?? null;
  const k = db
    .prepare(`INSERT INTO cotizaciones (cliente_id, validez_dias, subtotal, descuento, total, nota, usuario_id)
      VALUES (?, 15, ?, 0, ?, ?, ?)`)
    .run(id("clientes", clientes[0][0]), subtotal, subtotal, "Entrega en 24 horas. Pago a 30 días con crédito aprobado.", admin);
  const insD = db.prepare("INSERT INTO cotizacion_detalle (cotizacion_id, producto_id, cantidad, precio_unitario, subtotal) VALUES (?, ?, ?, ?, ?)");
  for (const l of lineas) insD.run(k.lastInsertRowid, l.id, l.cant, l.precio, l.subtotal);
})();

db.close(); // vuelca todo al archivo de la base
console.log(`Listo: ${productos.length} productos, ${clientes.length} clientes y 1 cotización en ${dbPath}`);
if (!crearUsuarios) process.exit(0);
const accesos = path.join(path.dirname(dbPath), "ACCESOS.txt");
fs.writeFileSync(
  accesos,
  [
    "Usuarios de prueba de la demo de la distribuidora farmacéutica",
    "",
    ...usuarios.map((u) => `${u.rol === "admin" ? "Administrador" : "Vendedor"}:  usuario ${u.usuario}   contraseña ${u.clave}`),
    "",
    "El administrador ve todo (costos, ganancias, reportes, usuarios). El vendedor vende, cotiza, registra cobros",
    "y consulta, pero no ve costos ni ganancias.",
    "",
  ].join("\n"),
);
console.log(`Usuarios y contraseñas en ${accesos}`);
