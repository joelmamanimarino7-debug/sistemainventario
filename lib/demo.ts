// Modo demo (MODO_DEMO=1): para versiones de prueba abiertas por internet a otras personas.
// Desactiva lo que toca la computadora donde corre el sistema: elegir la carpeta de respaldos,
// descargar respaldos y restaurar archivos subidos.
export const MODO_DEMO = process.env.MODO_DEMO === "1";
export const MENSAJE_DEMO = "No disponible en la versión de prueba.";
