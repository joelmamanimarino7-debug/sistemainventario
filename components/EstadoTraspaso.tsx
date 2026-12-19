import type { EstadoTraspaso } from "@/lib/traspasos";
import { Etiqueta } from "./ui";

export function EstadoTraspasoEtiqueta({ estado, faltante }: { estado: EstadoTraspaso; faltante?: boolean }) {
  if (estado === "en_camino") return <Etiqueta tono="ambar">En camino</Etiqueta>;
  if (estado === "anulado") return <Etiqueta>Anulado</Etiqueta>;
  return faltante ? <Etiqueta tono="rojo">Recibido con faltante</Etiqueta> : <Etiqueta tono="verde">Recibido</Etiqueta>;
}
