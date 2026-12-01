// Carga una tienda de ropa de ejemplo («Moda Valentina») con prendas en varias tallas y colores.
// Sirve para mostrar el módulo de tallas y colores y para el video de muestra.
// Uso:  INVENTARIO_DB=data/demo-ropa.db node scripts/seed-ropa.mjs
// Solo inserta datos si la base no tiene productos. Las fotos se toman de images/ropa/ (Pexels,
// licencia libre). Precios y stock inventados, solo para la demostración.

import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const dbPath = process.env.INVENTARIO_DB ?? path.join(process.cwd(), "data", "demo-ropa.db");
const dirImagenes = path.join(path.dirname(dbPath), "imagenes");
const dirFotos = path.join(process.cwd(), "images", "ropa");

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(fs.readFileSync(path.join(process.cwd(), "lib", "schema.sql"), "utf8"));

const hay = db.prepare("SELECT COUNT(*) AS n FROM productos").get().n;
if (hay > 0) {
  console.log(`La base ${dbPath} ya tiene ${hay} productos. No se cargó nada.`);
  process.exit(0);
}

/** Mismo procesamiento que lib/imagenes.ts: grande + miniatura en webp. */
async function procesarFoto(archivo) {
  const ruta = path.join(dirFotos, archivo);
  if (!fs.existsSync(ruta)) {
    console.warn(`  (sin foto: no se encontró images/ropa/${archivo})`);
    return null;
  }
  const buf = await sharp(fs.readFileSync(ruta)).rotate().toBuffer();
  const id = crypto.randomUUID();
  fs.mkdirSync(dirImagenes, { recursive: true });
  await sharp(buf).resize(1200, 1200, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(dirImagenes, `${id}.webp`));
  await sharp(buf).resize(240, 240, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(dirImagenes, `${id}-mini.webp`));
  return id;
}

// Igual que lib/tallas.ts
const parteCodigo = (t, largo) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, largo);
const codigoVariante = (base, talla, color) =>
  [base, talla ? parteCodigo(talla, 5) : "", color ? parteCodigo(color, 3) : ""].filter(Boolean).join("-");
const nombreVariante = (base, talla, color) => [base, talla, color].filter(Boolean).join(" · ");

const proveedor = "Confecciones El Alto";
// stock: por color, una lista con la cantidad de cada talla (en el mismo orden que `tallas`).
const prendas = [
  {
    nombre: "Polera básica de algodón", codigo: "POL", categoria: "Poleras", costo: 35, venta: 70, minimo: 2,
    tallas: ["S", "M", "L", "XL"],
    stock: { Negro: [6, 9, 7, 3], Blanco: [5, 8, 4, 0], Azul: [4, 6, 1, 2] },
    material: "Algodón 100%", ubicacion: "Mesa 1", foto: "pexels-anna-nekrashevich-8532616.jpg",
    descripcion: "Polera cuello redondo, manga corta. Tela suave y fresca.",
  },
  {
    nombre: "Jean skinny", codigo: "JEA", categoria: "Pantalones", costo: 120, venta: 220, minimo: 2,
    tallas: ["28", "30", "32", "34", "36"],
    stock: { "Azul clásico": [3, 5, 6, 4, 1], Negro: [2, 4, 3, 0, 2] },
    material: "Denim con elastano", ubicacion: "Estante A", foto: "pexels-mademoiselle-shot-2955122-4546763.jpg",
    descripcion: "Jean tiro alto, corte ajustado.",
  },
  {
    nombre: "Polerón con capucha", codigo: "PLR", categoria: "Polerones", costo: 110, venta: 190, minimo: 2,
    tallas: ["S", "M", "L", "XL"],
    stock: { Beige: [3, 5, 4, 2], Negro: [2, 6, 5, 3] },
    material: "Algodón perchado", ubicacion: "Colgador 2", foto: "pexels-artempodrez-6786666.jpg",
    descripcion: "Polerón abrigado con capucha y bolsillo canguro.",
  },
  {
    nombre: "Chamarra de jean", codigo: "CHA", categoria: "Chamarras", costo: 220, venta: 380, minimo: 1,
    tallas: ["S", "M", "L"],
    stock: { Celeste: [2, 3, 2] },
    material: "Denim", ubicacion: "Colgador 1", foto: "pexels-arturoaez225-13662420.jpg",
    descripcion: "Chamarra de jean clásica con bolsillos al pecho.",
  },
  {
    nombre: "Camisa manga larga", codigo: "CAM", categoria: "Camisas", costo: 90, venta: 160, minimo: 2,
    tallas: ["S", "M", "L", "XL"],
    stock: { "Verde olivo": [2, 4, 3, 1], Blanco: [3, 5, 4, 2] },
    material: "Lino y algodón", ubicacion: "Colgador 3", foto: "pexels-ron-lach-9594952.jpg",
    descripcion: "Camisa con botones, ideal para oficina o salida.",
  },
  {
    nombre: "Vestido casual", codigo: "VES", categoria: "Vestidos", costo: 140, venta: 250, minimo: 1,
    tallas: ["S", "M", "L"],
    stock: { Rojo: [2, 3, 0], Negro: [1, 2, 2] },
    material: "Viscosa", ubicacion: "Colgador 4", foto: "pexels-marceloverfe-19895956.jpg",
    descripcion: "Vestido manga corta, liviano y cómodo.",
  },
  {
    nombre: "Zapatillas urbanas", codigo: "ZAP", categoria: "Calzado", costo: 230, venta: 390, minimo: 1,
    tallas: ["36", "37", "38", "39", "40", "41", "42"],
    stock: { Blanco: [1, 2, 3, 3, 2, 1, 0] },
    material: "Cuero sintético", ubicacion: "Vitrina", foto: "pexels-hurrahsuhail-11324518.jpg",
    descripcion: "Zapatillas livianas con plantilla acolchada.",
  },
];

console.log("Procesando fotos…");
for (const p of prendas) p.imagen = await procesarFoto(p.foto);

db.transaction(() => {
  const conf = db.prepare(
    "INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor",
  );
  conf.run("nombre_negocio", "Moda Valentina");
  conf.run("direccion", "Calle Comercio 245, La Paz");
  conf.run("telefono", "WhatsApp 700 00000");
  conf.run("mensaje_ticket", "¡Gracias por tu compra! Cambios hasta 7 días con esta nota.");
  conf.run("modulo_tallas", "1");

  const cats = [...new Set(prendas.map((p) => p.categoria))];
  for (const n of cats) db.prepare("INSERT INTO categorias (nombre) VALUES (?)").run(n);
  const prov = db.prepare("INSERT INTO proveedores (nombre, notas) VALUES (?, ?)").run(proveedor, "Proveedor de ejemplo.").lastInsertRowid;
  const idCat = (n) => db.prepare("SELECT id FROM categorias WHERE nombre = ?").get(n).id;

  const insG = db.prepare("INSERT INTO grupos_variantes (nombre, codigo) VALUES (?, ?)");
  const insP = db.prepare(`INSERT INTO productos (codigo, nombre, descripcion, categoria_id, proveedor_id, unidad,
      color, talla, grupo_id, material, precio_costo, precio_venta, stock, stock_minimo, ubicacion, imagen)
    VALUES (?, ?, ?, ?, ?, 'unidad', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insM = db.prepare(`INSERT INTO movimientos (producto_id, tipo, cantidad, stock_anterior, stock_resultante, nota)
    VALUES (?, 'entrada', ?, 0, ?, 'Stock inicial')`);

  let total = 0;
  for (const p of prendas) {
    const grupo = insG.run(p.nombre, p.codigo).lastInsertRowid;
    for (const [color, cantidades] of Object.entries(p.stock)) {
      p.tallas.forEach((talla, i) => {
        const stock = cantidades[i];
        const r = insP.run(
          codigoVariante(p.codigo, talla, color), nombreVariante(p.nombre, talla, color), p.descripcion,
          idCat(p.categoria), prov, color, talla, grupo, p.material,
          p.costo * 100, p.venta * 100, stock, p.minimo, p.ubicacion, p.imagen,
        );
        if (stock > 0) insM.run(r.lastInsertRowid, stock, stock);
        total++;
      });
    }
  }
  console.log(`Listo: ${prendas.length} prendas, ${total} productos (tallas y colores) en ${dbPath}`);
})();
