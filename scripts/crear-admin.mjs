// Crea un usuario administrador desde la consola (para un servidor de internet, donde el primer
// administrador no se puede crear desde la página). La contraseña se genera al azar y se muestra una vez.
//   INVENTARIO_DB=/opt/inventario/data/inventario.db node scripts/crear-admin.mjs "Nombre Apellido" usuario
import Database from "better-sqlite3";
import crypto from "node:crypto";
import path from "node:path";

const [nombre, usuario] = process.argv.slice(2);
if (!nombre || !usuario || !/^[a-zA-Z0-9._-]{3,30}$/.test(usuario)) {
  console.error('Uso: node scripts/crear-admin.mjs "Nombre" usuario   (usuario: 3 a 30 letras o números, sin espacios)');
  process.exit(1);
}
const db = new Database(process.env.INVENTARIO_DB ?? path.join(process.cwd(), "data", "inventario.db"));
if (db.prepare("SELECT 1 FROM usuarios WHERE usuario = ? COLLATE NOCASE").get(usuario)) {
  console.error(`Ya existe el usuario «${usuario}».`);
  process.exit(1);
}
const letras = "abcdefghjkmnpqrstuvwxyz";
const parte = () => Array.from(crypto.randomBytes(4), (b) => letras[b % letras.length]).join("");
const clave = `${parte()}-${crypto.randomInt(1000, 9999)}-${parte()}`;
const sal = crypto.randomBytes(16);
const hash = `scrypt:${sal.toString("hex")}:${crypto.scryptSync(clave, sal, 64).toString("hex")}`;
db.prepare("INSERT INTO usuarios (nombre, usuario, clave_hash, rol) VALUES (?, ?, ?, 'admin')").run(nombre, usuario, hash);
console.log(`Administrador creado. Usuario: ${usuario}   Contraseña: ${clave}`);
console.log("Entrégasela al cliente y pídele que la cambie en «Mi cuenta».");
