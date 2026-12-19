import { NextResponse } from "next/server";
import { usuarioActual } from "@/lib/auth";
import { buscarParaOperacion } from "@/lib/data/productos";
import { haySucursales } from "@/lib/sucursales";

// Buscador usado por las pantallas de Nueva venta, Entrada, Ajuste y Etiquetas.
export async function GET(req: Request) {
  const yo = await usuarioActual();
  if (!yo) return NextResponse.json({ error: "Sesión terminada" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  // Stock de la sucursal en la que se trabaja y, con sucursales, dónde más hay.
  const resultados = buscarParaOperacion(q, yo.sucursalId, haySucursales());
  // El costo solo lo ven los administradores.
  return NextResponse.json(yo.rol === "admin" ? resultados : resultados.map((p) => ({ ...p, precio_costo: 0 })));
}
