"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { UNIDADES, UNIDADES_MEDIDA } from "@/lib/config";
import { conciliarLotes, db, ErrorNegocio, registrarMovimiento } from "@/lib/db";
import { centavos, type EstadoForm, entero, mensajeError, numero, texto } from "@/lib/forms";
import { borrarImagen, guardarImagen } from "@/lib/imagenes";
import { sucursalParaOperar } from "@/lib/sucursales";
import { codigoVariante, MAX_VARIANTES, nombreVariante } from "@/lib/tallas";

/** Si el formulario trae una foto nueva, la procesa y guarda. Devuelve su id o null. */
async function fotoNueva(fd: FormData): Promise<string | null> {
  const archivo = fd.get("imagen");
  if (!(archivo instanceof File) || archivo.size === 0) return null;
  return guardarImagen(archivo);
}

/** Borra una foto del disco solo si ya ningún producto la usa (las tallas/colores de una prenda la comparten). */
async function borrarImagenSinUso(imagen: string | null) {
  if (!imagen) return;
  if (db.prepare("SELECT 1 FROM productos WHERE imagen = ?").get(imagen)) return;
  await borrarImagen(imagen);
}

type DatosProducto = {
  codigo: string | null;
  codigo_barras: string | null;
  nombre: string;
  descripcion: string | null;
  marca_id: number | null;
  modelo: string | null;
  categoria_id: number | null;
  proveedor_id: number | null;
  unidad: string;
  largo: number | null;
  ancho: number | null;
  alto: number | null;
  unidad_medida: string;
  color: string | null;
  talla: string | null;
  material: string | null;
  peso: number | null;
  precio_costo: number;
  precio_venta: number;
  stock_minimo: number;
  ubicacion: string | null;
  controla_vencimiento: number;
};

/** Lee y valida el formulario. Devuelve los datos limpios o los errores por campo. */
function leerFormulario(fd: FormData): { datos?: DatosProducto; campos?: Record<string, string> } {
  const campos: Record<string, string> = {};

  const nombre = texto(fd, "nombre");
  if (!nombre) campos.nombre = "El nombre es obligatorio.";

  const positivoOpcional = (clave: string) => {
    const n = numero(fd, clave);
    if (n != null && (Number.isNaN(n) || n < 0)) {
      campos[clave] = "Debe ser un número mayor o igual a 0.";
      return null;
    }
    return n;
  };
  const dineroObligatorio = (clave: string) => {
    const c = centavos(fd, clave);
    if (c == null) return 0;
    if (Number.isNaN(c) || c < 0) {
      campos[clave] = "Escribe un precio válido.";
      return 0;
    }
    return c;
  };

  const unidad = texto(fd, "unidad") ?? "unidad";
  const unidadMedida = texto(fd, "unidad_medida") ?? "cm";

  const datos: DatosProducto = {
    codigo: texto(fd, "codigo"),
    codigo_barras: texto(fd, "codigo_barras"),
    nombre: nombre ?? "",
    descripcion: texto(fd, "descripcion"),
    marca_id: entero(fd, "marca_id"),
    modelo: texto(fd, "modelo"),
    categoria_id: entero(fd, "categoria_id"),
    proveedor_id: entero(fd, "proveedor_id"),
    unidad: (UNIDADES as readonly string[]).includes(unidad) ? unidad : "unidad",
    largo: positivoOpcional("largo"),
    ancho: positivoOpcional("ancho"),
    alto: positivoOpcional("alto"),
    unidad_medida: (UNIDADES_MEDIDA as readonly string[]).includes(unidadMedida) ? unidadMedida : "cm",
    color: texto(fd, "color"),
    talla: texto(fd, "talla")?.slice(0, 30) ?? null,
    material: texto(fd, "material"),
    peso: positivoOpcional("peso"),
    precio_costo: dineroObligatorio("precio_costo"),
    precio_venta: dineroObligatorio("precio_venta"),
    stock_minimo: positivoOpcional("stock_minimo") ?? 0,
    ubicacion: texto(fd, "ubicacion"),
    controla_vencimiento: fd.get("controla_vencimiento") === "1" ? 1 : 0,
  };

  return Object.keys(campos).length ? { campos } : { datos };
}

/** Genera un código tipo P-00012 que no choque con uno existente. */
function generarCodigo(id: number): string {
  return codigoLibre(`P-${String(id).padStart(5, "0")}`, id);
}

/** Devuelve `base` si nadie lo usa; si no, base-1, base-2… */
function codigoLibre(base: string, idPropio = 0): string {
  let codigo = base;
  let n = 1;
  while (db.prepare("SELECT 1 FROM productos WHERE codigo = ? COLLATE NOCASE AND id <> ?").get(codigo, idPropio)) {
    codigo = `${base}-${n++}`;
  }
  return codigo;
}

const INSERTAR = `INSERT INTO productos (codigo, codigo_barras, nombre, descripcion, marca_id, modelo, categoria_id,
     proveedor_id, unidad, largo, ancho, alto, unidad_medida, color, talla, grupo_id, material, peso,
     precio_costo, precio_venta, stock_minimo, ubicacion, controla_vencimiento, imagen)
   VALUES (@codigo, @codigo_barras, @nombre, @descripcion, @marca_id, @modelo, @categoria_id,
     @proveedor_id, @unidad, @largo, @ancho, @alto, @unidad_medida, @color, @talla, @grupo_id, @material, @peso,
     @precio_costo, @precio_venta, @stock_minimo, @ubicacion, @controla_vencimiento, @imagen)`;

// ---------- Tallas y colores ----------

type Variante = { talla: string | null; color: string | null; stock: number };

/** Lee la lista de tallas/colores que arma el formulario (campo oculto "variantes", en JSON). */
function leerVariantes(fd: FormData): { variantes?: Variante[]; error?: string } {
  let crudo: unknown;
  try {
    crudo = JSON.parse(String(fd.get("variantes") ?? "[]"));
  } catch {
    return { error: "No se pudo leer la lista de tallas y colores." };
  }
  if (!Array.isArray(crudo) || crudo.length === 0) return { error: "Escribe al menos una talla o un color." };
  if (crudo.length > MAX_VARIANTES) return { error: `Máximo ${MAX_VARIANTES} combinaciones a la vez.` };

  const vistos = new Set<string>();
  const variantes: Variante[] = [];
  for (const v of crudo as Record<string, unknown>[]) {
    const limpiar = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim().replace(/\s+/g, " ").slice(0, 30) : null);
    const talla = limpiar(v?.talla);
    const color = limpiar(v?.color);
    const stock = Number(v?.stock ?? 0);
    if (!talla && !color) continue;
    if (!Number.isFinite(stock) || stock < 0) return { error: "El stock de cada talla debe ser 0 o más." };
    const clave = `${talla?.toLowerCase() ?? ""}|${color?.toLowerCase() ?? ""}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    variantes.push({ talla, color, stock });
  }
  if (!variantes.length) return { error: "Escribe al menos una talla o un color." };
  return { variantes };
}

/**
 * Crea un producto por cada talla/color del grupo, copiando los datos comunes (precios, categoría, foto…).
 * Debe llamarse dentro de una transacción. Devuelve los ids creados.
 */
function insertarVariantes(
  grupo: { id: number; nombre: string; codigo: string },
  datos: DatosProducto,
  imagen: string | null,
  variantes: Variante[],
  usuario: { nombre: string; sucursalId: number | null },
): number[] {
  // El stock inicial entra en la sucursal en la que se está trabajando.
  const sucursalId = variantes.some((v) => v.stock > 0) ? sucursalParaOperar(usuario, "cargar el stock inicial") : null;
  const existentes = db
    .prepare("SELECT talla, color FROM productos WHERE grupo_id = ?")
    .all(grupo.id) as { talla: string | null; color: string | null }[];
  const clave = (t: string | null, c: string | null) => `${t?.toLowerCase() ?? ""}|${c?.toLowerCase() ?? ""}`;
  const ya = new Set(existentes.map((e) => clave(e.talla, e.color)));

  const insertar = db.prepare(INSERTAR);
  const ids: number[] = [];
  for (const v of variantes) {
    if (ya.has(clave(v.talla, v.color))) {
      throw new ErrorNegocio(`Ya existe ${[v.talla, v.color].filter(Boolean).join(" ")} en esta prenda.`);
    }
    const r = insertar.run({
      ...datos,
      codigo: codigoLibre(codigoVariante(grupo.codigo, v.talla, v.color)),
      codigo_barras: null,
      nombre: nombreVariante(grupo.nombre, v.talla, v.color),
      talla: v.talla,
      color: v.color,
      grupo_id: grupo.id,
      imagen,
    });
    const id = Number(r.lastInsertRowid);
    ids.push(id);
    if (v.stock > 0 && sucursalId != null)
      registrarMovimiento({ productoId: id, sucursalId, tipo: "entrada", cantidad: v.stock, nota: "Stock inicial", usuario: usuario.nombre });
  }
  return ids;
}

export async function crearProducto(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const yo = await exigirAdmin();
  const { datos, campos } = leerFormulario(fd);
  if (!datos) return { error: "Revisa los campos marcados.", campos };

  // Prenda con tallas y colores: se crea un producto por cada combinación.
  const conVariantes = fd.get("con_variantes") === "1";
  let variantes: Variante[] = [];
  let stockInicial = 0;
  if (conVariantes) {
    const r = leerVariantes(fd);
    if (!r.variantes) return { error: r.error };
    variantes = r.variantes;
  } else {
    stockInicial = numero(fd, "stock_inicial") ?? 0;
    // Medicamentos: el stock inicial entra con su lote y fecha de vencimiento.
    if (datos.controla_vencimiento && stockInicial > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(texto(fd, "vence_inicial") ?? ""))
      return { error: "Revisa los campos marcados.", campos: { vence_inicial: "Escribe la fecha de vencimiento del stock inicial." } };
    if (Number.isNaN(stockInicial) || stockInicial < 0) {
      return { error: "Revisa los campos marcados.", campos: { stock_inicial: "Debe ser 0 o más." } };
    }
  }

  let imagen: string | null = null;
  try {
    imagen = await fotoNueva(fd);
  } catch (e) {
    return { error: mensajeError(e), campos: { imagen: mensajeError(e) } };
  }

  let destino: string;
  try {
    destino = db.transaction(() => {
      if (conVariantes) {
        const g = db.prepare("INSERT INTO grupos_variantes (nombre, codigo) VALUES (?, '')").run(datos.nombre);
        const grupoId = Number(g.lastInsertRowid);
        const codigoBase = (datos.codigo ?? `V-${String(grupoId).padStart(5, "0")}`).toUpperCase();
        db.prepare("UPDATE grupos_variantes SET codigo = ? WHERE id = ?").run(codigoBase, grupoId);
        const ids = insertarVariantes(
          { id: grupoId, nombre: datos.nombre, codigo: codigoBase },
          { ...datos, codigo: null, codigo_barras: null },
          imagen,
          variantes,
          yo,
        );
        return `/productos/${ids[0]}?creado=${ids.length}`;
      }

      const codigoTemporal = datos.codigo ?? `__tmp_${Date.now()}_${Math.random()}`;
      const r = db.prepare(INSERTAR).run({ ...datos, codigo: codigoTemporal, grupo_id: null, imagen });
      const id = Number(r.lastInsertRowid);

      if (!datos.codigo) {
        db.prepare("UPDATE productos SET codigo = ? WHERE id = ?").run(generarCodigo(id), id);
      }
      if (stockInicial > 0) {
        registrarMovimiento({
          productoId: id,
          sucursalId: sucursalParaOperar(yo, "cargar el stock inicial"),
          tipo: "entrada",
          cantidad: stockInicial,
          nota: "Stock inicial",
          lote: datos.controla_vencimiento ? { codigo: texto(fd, "lote_inicial"), vence: texto(fd, "vence_inicial") } : null,
          usuario: yo.nombre,
        });
      }
      return `/productos/${id}?creado=1`;
    })();
  } catch (e) {
    await borrarImagen(imagen); // no dejar fotos huérfanas
    return { error: mensajeError(e) };
  }

  revalidatePath("/", "layout");
  redirect(destino);
}

/** Agrega tallas o colores nuevos a una prenda que ya existe, copiando los datos de una de sus tallas. */
export async function agregarVariantes(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const yo = await exigirAdmin();
  const productoId = Number(fd.get("producto_id"));
  const ref = db.prepare("SELECT * FROM productos WHERE id = ?").get(productoId) as
    | (DatosProducto & { grupo_id: number | null; imagen: string | null })
    | undefined;
  if (!ref?.grupo_id) return { error: "Este producto no tiene tallas ni colores." };
  const grupo = db.prepare("SELECT id, nombre, codigo FROM grupos_variantes WHERE id = ?").get(ref.grupo_id) as
    | { id: number; nombre: string; codigo: string }
    | undefined;
  if (!grupo) return { error: "No se encontró la prenda." };

  const { variantes, error } = leerVariantes(fd);
  if (!variantes) return { error };

  // Datos comunes copiados de la talla de referencia (la talla, el color, el código y el stock son de cada una).
  const comunes: DatosProducto = {
    codigo: null,
    codigo_barras: null,
    nombre: grupo.nombre,
    descripcion: ref.descripcion,
    marca_id: ref.marca_id,
    modelo: ref.modelo,
    categoria_id: ref.categoria_id,
    proveedor_id: ref.proveedor_id,
    unidad: ref.unidad,
    largo: ref.largo,
    ancho: ref.ancho,
    alto: ref.alto,
    unidad_medida: ref.unidad_medida,
    color: null,
    talla: null,
    material: ref.material,
    peso: ref.peso,
    precio_costo: ref.precio_costo,
    precio_venta: ref.precio_venta,
    stock_minimo: ref.stock_minimo,
    ubicacion: ref.ubicacion,
    controla_vencimiento: ref.controla_vencimiento,
  };

  let ids: number[];
  try {
    ids = db.transaction(() => insertarVariantes(grupo, comunes, ref.imagen, variantes, yo))();
  } catch (e) {
    return { error: mensajeError(e) };
  }
  revalidatePath("/", "layout");
  return { ok: ids.length === 1 ? "Se agregó 1 talla/color." : `Se agregaron ${ids.length} tallas/colores.` };
}

export async function actualizarProducto(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const id = Number(fd.get("id"));
  const { datos, campos } = leerFormulario(fd);
  if (!datos) return { error: "Revisa los campos marcados.", campos };
  if (!datos.codigo) return { error: "Revisa los campos marcados.", campos: { codigo: "El código no puede quedar vacío." } };

  const actual = db.prepare("SELECT imagen, grupo_id, controla_vencimiento FROM productos WHERE id = ?").get(id) as
    | { imagen: string | null; grupo_id: number | null; controla_vencimiento: number }
    | undefined;
  if (!actual) return { error: "El producto no existe." };

  let nueva: string | null = null;
  try {
    nueva = await fotoNueva(fd);
  } catch (e) {
    return { error: mensajeError(e), campos: { imagen: mensajeError(e) } };
  }
  const quitar = fd.get("quitar_imagen") === "1";
  const imagen = nueva ?? (quitar ? null : actual.imagen);

  // En una prenda con tallas/colores, el formulario trae el nombre de la prenda («Polera básica»)
  // y el nombre completo se arma con la talla y el color.
  const grupoId = actual.grupo_id;
  const nombreBase = datos.nombre;
  if (grupoId) datos.nombre = nombreVariante(nombreBase, datos.talla, datos.color);
  const aTodas = grupoId != null && fd.get("aplicar_grupo") === "1";
  const fotosAnteriores = new Set<string>();

  try {
    db.transaction(() => {
      const r = db
        .prepare(
          `UPDATE productos SET codigo=@codigo, codigo_barras=@codigo_barras, nombre=@nombre,
             descripcion=@descripcion, marca_id=@marca_id, modelo=@modelo, categoria_id=@categoria_id,
             proveedor_id=@proveedor_id, unidad=@unidad, largo=@largo, ancho=@ancho, alto=@alto,
             unidad_medida=@unidad_medida, color=@color, talla=@talla, material=@material, peso=@peso,
             precio_costo=@precio_costo, precio_venta=@precio_venta, stock_minimo=@stock_minimo,
             ubicacion=@ubicacion, controla_vencimiento=@controla_vencimiento, imagen=@imagen,
             actualizado_en=datetime('now','localtime')
           WHERE id=@id`,
        )
        .run({ ...datos, imagen, id });
      if (r.changes === 0) throw new ErrorNegocio("El producto no existe.");
      // Se activa el control de vencimiento: el stock que ya había queda en un lote «sin fecha».
      // Se desactiva: los lotes dejan de usarse (si se vuelve a activar, se arma de nuevo desde el stock).
      if (datos.controla_vencimiento && !actual.controla_vencimiento) conciliarLotes(db, id);
      if (!datos.controla_vencimiento && actual.controla_vencimiento) db.prepare("UPDATE lotes SET stock = 0 WHERE producto_id = ?").run(id);
      if (actual.imagen) fotosAnteriores.add(actual.imagen);

      if (aTodas) {
        // Los datos comunes pasan a todas las tallas y colores de la prenda (cada una conserva
        // su código, código de barras, talla, color y stock).
        db.prepare("UPDATE grupos_variantes SET nombre = ? WHERE id = ?").run(nombreBase, grupoId);
        const hermanas = db
          .prepare("SELECT id, talla, color, imagen FROM productos WHERE grupo_id = ? AND id <> ?")
          .all(grupoId, id) as { id: number; talla: string | null; color: string | null; imagen: string | null }[];
        const upd = db.prepare(
          `UPDATE productos SET nombre=@nombre, descripcion=@descripcion, marca_id=@marca_id, modelo=@modelo,
             categoria_id=@categoria_id, proveedor_id=@proveedor_id, unidad=@unidad, material=@material,
             precio_costo=@precio_costo, precio_venta=@precio_venta, stock_minimo=@stock_minimo,
             ubicacion=@ubicacion, imagen=@imagen, actualizado_en=datetime('now','localtime')
           WHERE id=@id`,
        );
        for (const h of hermanas) {
          if (h.imagen) fotosAnteriores.add(h.imagen);
          upd.run({ ...datos, nombre: nombreVariante(nombreBase, h.talla, h.color), imagen, id: h.id });
        }
      }
    })();
  } catch (e) {
    await borrarImagen(nueva);
    return { error: mensajeError(e) };
  }

  // Las fotos que ya no usa ningún producto se borran del disco.
  for (const f of fotosAnteriores) if (f !== imagen) await borrarImagenSinUso(f);

  revalidatePath("/", "layout");
  redirect(`/productos/${id}?guardado=1`);
}

/** "Eliminar" un producto = desactivarlo. Conserva su historial de ventas y movimientos. */
export async function cambiarEstadoProducto(fd: FormData) {
  await exigirAdmin();
  const id = Number(fd.get("id"));
  const activo = fd.get("activo") === "1" ? 1 : 0;
  db.prepare("UPDATE productos SET activo = ?, actualizado_en = datetime('now','localtime') WHERE id = ?").run(
    activo,
    id,
  );
  revalidatePath("/", "layout");
}
