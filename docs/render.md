# Demo gratis en Render (sin tarjeta)

Para que clientes prueben el sistema con un **link fijo** (`https://demo-inventario.onrender.com` o parecido),
**sin tener tu Mac encendida y sin pagar**. Render toma el sistema directamente desde GitHub.

**Solo para demos.** En el plan gratuito, Render se duerme tras 15 minutos sin visitas (la primera visita
después tarda alrededor de un minuto en despertar) y **borra los datos al reiniciarse**: cada reinicio vuelve
a dejar la distribuidora farmacéutica de ejemplo, limpia. Para un cliente real hace falta un servidor con
disco permanente (ver `docs/servidor-oracle.md` o un servidor pagado).

> Los nombres de los menús de Render pueden cambiar. Si no encuentras uno exacto, busca el más parecido.

## 1. Crear la cuenta (lo haces tú)

1. Entra a <https://render.com> → **Get Started**.
2. Elige **GitHub** para registrarte con tu cuenta de GitHub y acepta el acceso que pide Render (puedes darle
   acceso solo al repositorio `sistemainventario`).

## 2. Crear la demo

1. En el panel de Render: **New → Blueprint**.
2. Elige el repositorio **sistemainventario** y la rama donde está `render.yaml`.
3. Render muestra el servicio **demo-inventario** (plan Free) y pide dos valores:
   - **DEMO_CLAVE_ADMIN**: la contraseña del usuario `admin` (administrador de prueba).
   - **DEMO_CLAVE_VENDEDOR**: la contraseña del usuario `vendedor`.

   Usa contraseñas fáciles de compartir pero que no sean obvias (al menos 8 caracteres). Quedan guardadas en
   Render → servicio → **Environment**, donde puedes verlas o cambiarlas.
4. **Apply** / **Deploy Blueprint**. La primera vez tarda unos 5 a 10 minutos (instala y compila).
5. Arriba aparece el link del servicio (`https://….onrender.com`). Ese es el link de la demo.

## 3. Compartir

- Link: el de Render.
- Usuarios: `admin` y `vendedor`, con las contraseñas que pusiste.
- Avisa que la primera carga puede tardar un minuto si nadie la usó en un rato.

## Actualizar la demo

Cada vez que se suben cambios a la rama de GitHub que elegiste, Render vuelve a instalar y publicar solo.

## Si algo falla

| Síntoma | Qué revisar |
|---|---|
| El deploy termina en error | Render → servicio → **Logs**. Si dice que faltan DEMO_CLAVE_…, agrégalas en **Environment**. |
| Tarda en abrir | Normal la primera vez tras 15 minutos sin uso (se estaba despertando). |
| Los datos que cargaron desaparecieron | Normal en el plan gratuito: al reiniciar vuelve a la demo limpia. |
| Render pide tarjeta | Cambiaron sus condiciones: avísame y vemos otra opción. |
