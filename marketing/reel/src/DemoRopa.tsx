import type { ReactNode } from "react";
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame } from "remotion";
import { Fondo } from "./Personalizacion";

// Video de muestra para TIENDAS DE ROPA (vertical 1080×1920, 30 fps, sin voz).
// Pantallas reales del sistema con la tienda de ejemplo «Moda Valentina» (capturas en
// public/pantallas-ropa/, se generan con scripts/capturas-ropa.mjs) y textos que explican cada paso.

export const FPS_ROPA = 30;
const C = {
  marino: "#1f446b",
  noche: "#182436",
  azul: "#2f6fa3",
  celeste: "#58d2ea",
  blanco: "#ffffff",
  texto: "#182436",
  gris: "#66768a",
};
const LETRA = '"Avenir Next", "Avenir", "Helvetica Neue", Helvetica, sans-serif';

type Caja = { x: number; y: number; w: number; h: number }; // en fracciones de la captura
type Escena = {
  etiqueta: string; // título corto arriba
  texto: string; // explicación debajo del celular
  imagen?: string;
  resalte?: Caja;
  escaneo?: boolean;
  comparar?: { izq: string; der: string; resalte: Caja };
  dur?: number; // segundos (por defecto DUR)
};

const INTRO = 3.4; // segundos
const DUR = 3.9;
const OUTRO = 5;

const ESCENAS: Escena[] = [
  {
    etiqueta: "📱 Tu tienda, en tu celular",
    texto: "Con el nombre de tu tienda. Ventas del día y ganancias al instante.",
    imagen: "inicio",
    resalte: { x: 0.02, y: 0.005, w: 0.48, h: 0.047 },
  },
  {
    etiqueta: "👕 Registra cada prenda",
    texto: "Con todas sus tallas y colores de una sola vez.",
    imagen: "nueva_prenda",
    resalte: { x: 0.03, y: 0.635, w: 0.94, h: 0.2 },
  },
  {
    etiqueta: "📦 Stock por talla y color",
    texto: "Ves al instante qué talla se agotó (en rojo).",
    imagen: "prenda_tallas",
    resalte: { x: 0.615, y: 0.46, w: 0.11, h: 0.05 },
  },
  {
    etiqueta: "🏷️ Etiquetas con código",
    texto: "Imprime una etiqueta para cada prenda, con su talla y precio.",
    imagen: "etiquetas",
    resalte: { x: 0.065, y: 0.14, w: 0.69, h: 0.165 },
  },
  {
    etiqueta: "📷 Vende escaneando",
    texto: "Con un lector o con la cámara del celular.",
    imagen: "venta_carrito",
    resalte: { x: 0.825, y: 0.225, w: 0.13, h: 0.062 },
    escaneo: true,
  },
  {
    etiqueta: "💳 Efectivo, QR o tarjeta",
    texto: "Registra cómo te pagaron. El stock baja solo.",
    imagen: "venta_cobro",
    resalte: { x: 0.075, y: 0.455, w: 0.85, h: 0.115 },
  },
  {
    etiqueta: "🧾 Nota de venta",
    texto: "Se imprime al momento en tu ticketera.",
    imagen: "nota_venta",
    resalte: { x: 0.145, y: 0.165, w: 0.71, h: 0.075 },
  },
  {
    etiqueta: "🔔 Avisos de stock bajo",
    texto: "Te dice qué tallas se acaban, para reponer a tiempo.",
    imagen: "reabastecer",
    resalte: { x: 0.5, y: 0.23, w: 0.24, h: 0.44 },
  },
  {
    etiqueta: "💵 Cierre de caja",
    texto: "Sabes al final del día si falta o sobra dinero.",
    imagen: "cierre_caja",
    resalte: { x: 0.035, y: 0.405, w: 0.93, h: 0.105 },
  },
  {
    etiqueta: "📈 ¿Qué se vende más?",
    texto: "Ventas y ganancia por categoría, por día o por mes.",
    imagen: "reportes_categoria",
    resalte: { x: 0.035, y: 0.165, w: 0.93, h: 0.2 },
  },
  {
    etiqueta: "👥 Tus vendedores",
    texto: "Venden, pero no ven tus costos ni tus ganancias.",
    comparar: { izq: "producto_admin", der: "producto_vendedora", resalte: { x: 0.035, y: 0.567, w: 0.93, h: 0.14 } },
    dur: 4.6,
  },
];

// Inicio de cada escena (s)
const INICIOS: number[] = [];
{
  let t = INTRO;
  for (const e of ESCENAS) {
    INICIOS.push(t);
    t += e.dur ?? DUR;
  }
}
const FIN_ESCENAS = INICIOS[INICIOS.length - 1] + (ESCENAS[ESCENAS.length - 1].dur ?? DUR);
export const DURACION_ROPA = Math.ceil((FIN_ESCENAS + OUTRO) * FPS_ROPA);

// ---------- Utilidades ----------
const f = (s: number) => Math.round(s * FPS_ROPA);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
function resorte(frame: number, desde: number, damping = 14) {
  return spring({ frame: frame - desde, fps: FPS_ROPA, config: { damping, mass: 0.6, stiffness: 150 } });
}
function suave(frame: number, desde: number, dur: number) {
  return interpolate(frame, [desde, desde + dur], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
}

// ---------- Intro ----------

function Intro() {
  const frame = useCurrentFrame();
  const fin = f(INTRO);
  if (frame > fin + 2) return null;
  const sale = suave(frame, fin - 12, 14);
  const prendas = ["👕", "👖", "👗", "🧥", "👟"];
  const titulo = resorte(frame, 8, 13);
  const sub = resorte(frame, 26, 14);
  return (
    <AbsoluteFill style={{ transform: `translateY(${-sale * 100}%)`, fontFamily: LETRA }}>
      <Fondo />
      <div style={{ position: "absolute", top: 520, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 26 }}>
        {prendas.map((p, i) => {
          const s = resorte(frame, 2 + i * 4, 10);
          return (
            <div
              key={p}
              style={{
                width: 150,
                height: 150,
                borderRadius: 40,
                background: C.blanco,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 86,
                boxShadow: "0 20px 40px -18px rgba(24,36,54,0.45)",
                transform: `translateY(${(1 - s) * 80}px) scale(${0.6 + s * 0.4}) rotate(${(1 - s) * (i % 2 ? 12 : -12)}deg)`,
                opacity: s,
              }}
            >
              {p}
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", top: 780, left: 70, right: 70, textAlign: "center" }}>
        <div
          style={{
            fontSize: 104,
            fontWeight: 800,
            lineHeight: 1.08,
            color: C.marino,
            opacity: titulo,
            transform: `translateY(${(1 - titulo) * 40}px)`,
          }}
        >
          ¿Tienes una
          <br />
          tienda de ropa?
        </div>
        <div
          style={{
            marginTop: 44,
            display: "inline-block",
            padding: "20px 40px",
            borderRadius: 999,
            background: C.marino,
            color: C.blanco,
            fontSize: 50,
            fontWeight: 700,
            opacity: sub,
            transform: `scale(${0.85 + sub * 0.15})`,
          }}
        >
          Controla tu stock por talla y color
        </div>
      </div>
    </AbsoluteFill>
  );
}

// ---------- Pantallas ----------

function Resalte({ caja, desde }: { caja: Caja; desde: number }) {
  const frame = useCurrentFrame();
  const p = resorte(frame, f(desde) + 10, 12);
  const pulso = 0.75 + 0.25 * Math.sin((frame - f(desde)) / 5);
  return (
    <div
      style={{
        position: "absolute",
        left: `${caja.x * 100}%`,
        top: `${caja.y * 100}%`,
        width: `${caja.w * 100}%`,
        height: `${caja.h * 100}%`,
        borderRadius: 16,
        border: `6px solid ${C.celeste}`,
        boxShadow: `0 0 0 6px rgba(88,210,234,0.25), 0 0 28px rgba(88,210,234,${0.5 * pulso})`,
        opacity: p,
        transform: `scale(${1.25 - p * 0.25})`,
      }}
    />
  );
}

/** Línea láser que recorre el buscador, como un escáner de código de barras. */
function Escaneo({ desde }: { desde: number }) {
  const frame = useCurrentFrame();
  const local = frame - f(desde) - 14;
  if (local < 0) return null;
  const x = (Math.sin(local / 7) + 1) / 2;
  return (
    <div style={{ position: "absolute", left: "4%", width: "77%", top: "18.6%", height: "5%", overflow: "hidden", borderRadius: 14 }}>
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: `${x * 100}%`,
          width: 8,
          background: "#ff3b3b",
          boxShadow: "0 0 18px 6px rgba(255,59,59,0.6)",
        }}
      />
    </div>
  );
}

function Telefono({ imagen, ancho, children }: { imagen: string; ancho: number; children?: ReactNode }) {
  const alto = ancho / (1170 / 2532);
  return (
    <div
      style={{
        width: ancho + 28,
        padding: 14,
        borderRadius: 64,
        background: C.noche,
        boxShadow: "0 40px 90px -30px rgba(24,36,54,0.6), inset 0 0 0 2px #384657",
      }}
    >
      <div style={{ position: "relative", width: ancho, height: alto, borderRadius: 50, overflow: "hidden", background: "#eef2f6" }}>
        <Img src={staticFile(`pantallas-ropa/${imagen}.png`)} style={{ width: "100%", height: "100%", display: "block" }} />
        {children}
      </div>
    </div>
  );
}

function Etiqueta({ texto, desde }: { texto: string; desde: number }) {
  const frame = useCurrentFrame();
  const p = resorte(frame, f(desde) + 2, 13);
  return (
    <div
      style={{
        padding: "18px 38px",
        borderRadius: 999,
        background: C.marino,
        color: C.blanco,
        fontFamily: LETRA,
        fontSize: 50,
        fontWeight: 700,
        whiteSpace: "nowrap",
        boxShadow: "0 16px 36px -16px rgba(31,68,107,0.8)",
        opacity: p,
        transform: `translateY(${(1 - p) * -30}px) scale(${0.9 + p * 0.1})`,
      }}
    >
      {texto}
    </div>
  );
}

function Explicacion({ texto, desde }: { texto: string; desde: number }) {
  const frame = useCurrentFrame();
  const p = resorte(frame, f(desde) + 8, 15);
  return (
    <div
      style={{
        maxWidth: 940,
        padding: "26px 40px 28px",
        borderRadius: 34,
        background: "rgba(255,255,255,0.96)",
        boxShadow: "0 22px 50px -26px rgba(24,36,54,0.55)",
        fontFamily: LETRA,
        fontSize: 48,
        fontWeight: 700,
        lineHeight: 1.22,
        color: C.texto,
        textAlign: "center",
        opacity: p,
        transform: `translateY(${(1 - p) * 40}px)`,
      }}
    >
      {texto}
    </div>
  );
}

function Comparar({ e, desde }: { e: Escena; desde: number }) {
  const frame = useCurrentFrame();
  const candado = resorte(frame, f(desde) + 18, 11);
  const ancho = 404;
  const titulo = (texto: string, oscuro: boolean) => (
    <div style={{ marginBottom: 18, textAlign: "center", fontFamily: LETRA, fontSize: 42, fontWeight: 800, color: oscuro ? C.marino : C.azul }}>
      {texto}
    </div>
  );
  return (
    <div style={{ position: "absolute", top: 290, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 40 }}>
      <div>
        {titulo("Tú", true)}
        <Telefono imagen={e.comparar!.izq} ancho={ancho}>
          <Resalte caja={e.comparar!.resalte} desde={desde} />
        </Telefono>
      </div>
      <div style={{ position: "relative" }}>
        {titulo("Tu vendedora", false)}
        <Telefono imagen={e.comparar!.der} ancho={ancho} />
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 560,
            transform: `translateX(-50%) scale(${0.5 + candado * 0.5})`,
            opacity: candado,
            padding: "16px 26px",
            borderRadius: 24,
            background: C.noche,
            color: C.blanco,
            fontFamily: LETRA,
            fontSize: 34,
            fontWeight: 700,
            textAlign: "center",
            whiteSpace: "nowrap",
            boxShadow: "0 20px 40px -14px rgba(0,0,0,0.55)",
          }}
        >
          🔒 Sin costos
          <br />
          ni ganancias
        </div>
      </div>
    </div>
  );
}

const DUR_EMPUJE = 12;

/** Posición de la escena k como carrusel: 1 = a la derecha, 0 = en pantalla, -1 = ya salió. */
function posicionEscena(frame: number, k: number) {
  const entra = k === 0 ? 1 : suave(frame, f(INICIOS[k]) - 4, DUR_EMPUJE);
  const sale = k === ESCENAS.length - 1 ? 0 : suave(frame, f(INICIOS[k + 1]) - 4, DUR_EMPUJE);
  return 1 - entra - sale;
}

function Pantallas() {
  const frame = useCurrentFrame();
  const desde = f(INTRO) - 12;
  const entra = suave(frame, desde, 14);
  if (frame < desde || frame > f(FIN_ESCENAS) + 2) return null;
  const actual = INICIOS.reduce((k, t, i) => (frame >= f(t) - 4 ? i : k), 0);
  const e = ESCENAS[actual];
  return (
    <AbsoluteFill style={{ transform: `translateY(${(1 - entra) * 100}%)` }}>
      <Fondo />
      <div style={{ position: "absolute", top: 150, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <Etiqueta key={`e${actual}`} texto={e.etiqueta} desde={INICIOS[actual]} />
      </div>
      {ESCENAS.map((esc, k) => {
        const pos = posicionEscena(frame, k);
        if (pos <= -1 || pos >= 1) return null;
        return (
          <AbsoluteFill key={k} style={{ transform: `translateX(${pos * 100}%)` }}>
            {esc.comparar ? (
              <Comparar e={esc} desde={INICIOS[k]} />
            ) : (
              <div style={{ position: "absolute", top: 290, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
                <Telefono imagen={esc.imagen!} ancho={480}>
                  {esc.resalte && <Resalte caja={esc.resalte} desde={INICIOS[k]} />}
                  {esc.escaneo && <Escaneo desde={INICIOS[k]} />}
                </Telefono>
              </div>
            )}
          </AbsoluteFill>
        );
      })}
      <div style={{ position: "absolute", top: 1425, left: 50, right: 50, display: "flex", justifyContent: "center" }}>
        <Explicacion key={`x${actual}`} texto={e.texto} desde={INICIOS[actual]} />
      </div>
      <Progreso actual={actual} />
    </AbsoluteFill>
  );
}

/** Puntitos de avance abajo. */
function Progreso({ actual }: { actual: number }) {
  return (
    <div style={{ position: "absolute", bottom: 120, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 14 }}>
      {ESCENAS.map((_, i) => (
        <div
          key={i}
          style={{
            width: i === actual ? 46 : 14,
            height: 14,
            borderRadius: 999,
            background: i <= actual ? C.marino : "rgba(31,68,107,0.22)",
          }}
        />
      ))}
    </div>
  );
}

// ---------- Cierre ----------

function Cierre() {
  const frame = useCurrentFrame();
  const t0 = f(FIN_ESCENAS);
  const entra = suave(frame, t0 - 6, 12);
  const logo = resorte(frame, t0 + 4, 12);
  const texto = resorte(frame, t0 + 14, 14);
  const boton = resorte(frame, t0 + 26, 11);
  if (frame < t0 - 6) return null;
  return (
    <AbsoluteFill style={{ opacity: entra, fontFamily: LETRA, alignItems: "center", justifyContent: "center" }}>
      <Fondo />
      <div
        style={{
          width: 900,
          borderRadius: 52,
          overflow: "hidden",
          boxShadow: "0 40px 90px -30px rgba(24,36,54,0.5)",
          transform: `scale(${0.8 + logo * 0.2})`,
          opacity: logo,
          marginTop: -120,
        }}
      >
        <Img src={staticFile("logo.png")} style={{ width: "100%", display: "block" }} />
      </div>
      <div style={{ marginTop: 60, textAlign: "center", opacity: texto, transform: `translateY(${(1 - texto) * 40}px)` }}>
        <div style={{ fontSize: 56, fontWeight: 800, color: C.texto }}>Sistema de inventario y ventas</div>
        <div style={{ fontSize: 46, fontWeight: 600, color: C.azul, marginTop: 10 }}>para tiendas de ropa y calzado</div>
      </div>
      <div
        style={{
          marginTop: 50,
          padding: "24px 48px",
          borderRadius: 999,
          background: C.marino,
          color: C.blanco,
          fontSize: 48,
          fontWeight: 700,
          boxShadow: "0 20px 40px -18px rgba(31,68,107,0.8)",
          opacity: boton,
          transform: `scale(${(0.8 + boton * 0.2) * (1 + 0.025 * Math.sin((frame - t0) / 6))})`,
        }}
      >
        📩 Escríbeme y te lo muestro
      </div>
    </AbsoluteFill>
  );
}

export const DemoRopa = () => (
  <AbsoluteFill style={{ background: "#eef2f6" }}>
    <Pantallas />
    <Intro />
    <Cierre />
  </AbsoluteFill>
);
