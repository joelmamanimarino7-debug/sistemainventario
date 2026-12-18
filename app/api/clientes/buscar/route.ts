import { NextResponse } from "next/server";
import { usuarioActual } from "@/lib/auth";
import { buscarClientes } from "@/lib/creditos";

// Buscador de clientes de Nueva venta y Cotizaciones (con su saldo y límite de crédito).
export async function GET(req: Request) {
  if (!(await usuarioActual())) return NextResponse.json([], { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return NextResponse.json(buscarClientes(q));
}
