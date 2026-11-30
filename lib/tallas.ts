// Módulo de tallas y colores (ropa, calzado). Funciones que usan tanto el servidor como el navegador.
//
// Cada combinación de talla y color es un producto normal: tiene su propio código, código de barras,
// stock y movimientos. Lo único que los une es el grupo (grupos_variantes), que sirve para mostrarlos
// juntos en una tabla de tallas × colores y para agregar más tallas o colores después.

/** Tallas rápidas para elegir con un clic. */
export const TALLAS_SUGERIDAS: { titulo: string; tallas: string[] }[] = [
  { titulo: "Ropa", tallas: ["XS", "S", "M", "L", "XL", "XXL"] },
  { titulo: "Niños", tallas: ["2", "4", "6", "8", "10", "12", "14", "16"] },
  { titulo: "Pantalón", tallas: ["28", "30", "32", "34", "36", "38", "40"] },
  { titulo: "Calzado", tallas: ["35", "36", "37", "38", "39", "40", "41", "42", "43", "44"] },
];

export const MAX_VARIANTES = 200;

const ORDEN_LETRAS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "2XL", "3XL", "4XL"];

/** Ordena tallas como se esperan en una tienda: XS, S, M, L… y los números de menor a mayor. */
export function compararTallas(a: string, b: string): number {
  const ia = ORDEN_LETRAS.indexOf(a.toUpperCase());
  const ib = ORDEN_LETRAS.indexOf(b.toUpperCase());
  if (ia >= 0 && ib >= 0) return ia - ib;
  const na = Number(a.replace(",", "."));
  const nb = Number(b.replace(",", "."));
  const numA = a.trim() !== "" && Number.isFinite(na);
  const numB = b.trim() !== "" && Number.isFinite(nb);
  if (numA && numB) return na - nb;
  // Letras antes que números; lo demás (ej. "Única") en orden alfabético.
  if (ia >= 0 !== ib >= 0) return ia >= 0 ? -1 : 1;
  if (numA !== numB) return numA ? -1 : 1;
  return a.localeCompare(b, "es", { sensitivity: "base" });
}

/** Separa lo que escribió el usuario ("S, M, L" o "Negro / Azul") en una lista sin repetidos. */
export function separarLista(texto: string): string[] {
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const parte of texto.split(/[,;/\n]+/)) {
    const v = parte.trim().replace(/\s+/g, " ").slice(0, 30);
    if (!v || vistos.has(v.toLowerCase())) continue;
    vistos.add(v.toLowerCase());
    lista.push(v);
  }
  return lista;
}

/** Nombre que se ve en ventas, tickets y reportes: «Polera básica · M · Negro». */
export function nombreVariante(base: string, talla: string | null, color: string | null): string {
  return [base.trim(), talla?.trim(), color?.trim()].filter(Boolean).join(" · ");
}

/** Texto corto para armar códigos: sin tildes, en mayúsculas, solo letras y números. */
export function parteCodigo(texto: string, largo: number): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, largo);
}

/** Código de cada talla/color a partir del código de la prenda: POL01 + M + Negro → POL01-M-NEG. */
export function codigoVariante(base: string, talla: string | null, color: string | null): string {
  return [base, talla ? parteCodigo(talla, 5) : "", color ? parteCodigo(color, 3) : ""].filter(Boolean).join("-");
}
