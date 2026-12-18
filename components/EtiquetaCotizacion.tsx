import type { EstadoCotizacion } from "@/lib/cotizaciones";
import { Etiqueta } from "./ui";

const ESTADOS: Record<EstadoCotizacion, { tono: "ambar" | "gris" | "verde" | "acento"; texto: string }> = {
  pendiente: { tono: "acento", texto: "Pendiente" },
  vencida: { tono: "ambar", texto: "Vencida" },
  vendida: { tono: "verde", texto: "Vendida" },
  anulada: { tono: "gris", texto: "Anulada" },
};

export function EtiquetaCotizacion({ estado }: { estado: EstadoCotizacion }) {
  return <Etiqueta tono={ESTADOS[estado].tono}>{ESTADOS[estado].texto}</Etiqueta>;
}
