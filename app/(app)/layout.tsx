import { Navegacion } from "@/components/Navegacion";
import { exigirUsuario } from "@/lib/auth";
import { MODO_DEMO } from "@/lib/demo";
import { obtenerNegocio } from "@/lib/negocio";
import { hayLotes } from "@/lib/lotes";
import { haySucursales, listarSucursales } from "@/lib/sucursales";

// Pantallas del sistema (con menú). Cada página vuelve a revisar la sesión por su cuenta;
// aquí solo se usa el usuario para armar el menú.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario();
  return (
    <>
      <Navegacion
        nombre={obtenerNegocio().nombre}
        usuario={usuario}
        ocultar={MODO_DEMO ? ["/respaldos"] : []}
        sucursales={haySucursales() ? listarSucursales().map((s) => ({ id: s.id, nombre: s.nombre })) : null}
        conLotes={hayLotes()}
      />
      <main className="lg:pl-60 print:pl-0">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
    </>
  );
}
