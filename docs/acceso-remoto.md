# Acceso desde internet con Cloudflare Tunnel

Guía para que el dueño del negocio vea su sistema **desde su casa o desde cualquier lugar**, sin
servidor pagado. El sistema sigue en la computadora del negocio (y sigue vendiendo aunque se corte
internet); Cloudflare lo publica en una dirección segura como `https://modavalentina.jmsoluciones.com`.

**Costo:** el túnel y la protección por correo (Cloudflare Access, hasta 50 usuarios) son gratis.
Solo se paga el dominio (un `.com` cuesta unos US$ 10–15 al año) y **un dominio sirve para todos
los clientes**: cada uno usa un subdominio (`cliente1.jmsoluciones.com`, `cliente2.jmsoluciones.com`…).

> Los nombres de los menús de Cloudflare cambian de vez en cuando. Si no encuentras uno exacto,
> busca la opción con un nombre parecido.

---

## Lo que se necesita

- La computadora del negocio con el sistema instalado (Windows o Mac), **encendida siempre** y con internet.
- Una cuenta gratuita de Cloudflare: <https://dash.cloudflare.com/sign-up>.
- Un dominio administrado en Cloudflare (se compra una sola vez para todos los clientes, ver paso 3).

## 1. Crear el administrador en el negocio (antes de publicar)

Instala el sistema y crea el usuario administrador **desde la propia computadora del negocio**
(`http://localhost:3000`). Por seguridad, el primer administrador no se puede crear desde internet.

## 2. Dejar el sistema arrancando solo

En la carpeta del sistema:

**Windows** (PowerShell **como administrador**):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-arranque.ps1
```

**Mac** (Terminal):

```bash
bash scripts/mac/instalar-arranque.sh
```

Esto compila la versión optimizada, lo arranca al encender la computadora (y lo vuelve a levantar si
se cae) y, en Windows, evita que la computadora se suspenda. En Mac, activa a mano el inicio de sesión
automático y "Evitar el reposo automático" en Ajustes.

Revisa que abra `http://localhost:3000`. El registro del servidor queda en `data/registros/servidor.log`.

> Recomendado: en la configuración de la computadora (BIOS), activar "encender al volver la luz"
> (*Restore on AC power loss*), para que después de un corte de luz todo vuelva solo.

## 3. Dominio en Cloudflare (una sola vez para todos los clientes)

- **Comprarlo en Cloudflare:** panel de Cloudflare → *Domain Registration* → *Register Domains*
  (a precio de costo, sin recargos).
- **O, si ya tienes uno en otro lugar:** *Add a site* → escribe tu dominio → plan **Free** → cambia los
  *nameservers* en tu proveedor por los que te indica Cloudflare.

## 4. Crear el túnel del cliente

1. Entra a **Zero Trust** (<https://one.dash.cloudflare.com>) → *Networks* → *Tunnels* → **Create a tunnel**.
2. Tipo **Cloudflared**. Nombre: el del cliente (ej. `moda-valentina`).
3. Elige el sistema operativo de la computadora del negocio. Cloudflare muestra **un comando con un
   token**. En la computadora del negocio:
   - **Windows:** instala cloudflared (`winget install --id Cloudflare.cloudflared` en PowerShell, o el
     instalador `.msi` que enlaza Cloudflare) y luego pega el comando en una ventana **de administrador**:
     `cloudflared.exe service install <token>`.
   - **Mac:** sigue los pasos que muestra Cloudflare para macOS y pega el comando
     `sudo cloudflared service install <token>`.

   Así el túnel queda como servicio y **arranca solo** con la computadora.
4. En **Public Hostname** (o *Published application routes*):
   - *Subdomain:* `modavalentina` · *Domain:* `jmsoluciones.com`
   - *Service:* tipo **HTTP**, URL **`localhost:3000`**
5. Guarda. En el listado, el túnel debe aparecer **Healthy**.

## 5. Decirle al sistema su dirección pública

En la carpeta del sistema crea el archivo **`.env.local`** con esta línea (la dirección del paso 4):

```
DOMINIO_REMOTO=modavalentina.jmsoluciones.com
```

Vuelve a ejecutar el script del paso 2 (compila de nuevo y reinicia). Sin esto, la página abre pero
los formularios (vender, guardar productos…) pueden dar error al usarlos desde internet.

## 6. Protección extra: código por correo (muy recomendado)

Con esto, antes de ver siquiera la pantalla de inicio de sesión, Cloudflare pide un código que llega
al correo del dueño. Un desconocido no llega ni a intentar contraseñas.

1. Zero Trust → *Access* → *Applications* → **Add an application** → **Self-hosted**.
2. Nombre: el del cliente. *Session duration:* **1 month** (pide el código una vez al mes).
3. *Public hostname:* el mismo del paso 4 (`modavalentina.jmsoluciones.com`).
4. Política: *Action* **Allow** → *Include* → **Emails** → el correo del dueño (y de quien él quiera).
5. Método de ingreso: **One-time PIN** (viene activado; no necesita configurar nada más).

Los vendedores, dentro del local, siguen entrando por el wifi (`http://localhost:3000` en la
computadora o `https://<ip>:3443` en los celulares) **sin** el código por correo. Si un vendedor
también necesita entrar desde fuera, agrega su correo en la política.

## 7. Probar

Desde un celular **con datos móviles (sin wifi)** abre `https://modavalentina.jmsoluciones.com`:
pide el código por correo, luego el usuario y contraseña del sistema. Haz una venta de prueba y
anúlala.

---

## Seguridad que ya trae el sistema

- **Bloqueo por contraseñas equivocadas desde internet:** 5 seguidas para un mismo usuario bloquean
  ese usuario 15 minutos (solo desde internet); 20 desde una misma conexión bloquean esa conexión
  15 minutos. Dentro del negocio no se bloquea a nadie, así nadie de afuera puede dejar sin acceso a
  la tienda.
- **El primer administrador** solo se crea desde el negocio, nunca desde internet.
- **Sesión cifrada:** desde internet la cookie de sesión solo viaja por https.
- **No se puede incrustar** el sistema dentro de otra página.

## Actualizar el sistema de un cliente

Copia la versión nueva en la carpeta (sin borrar `data/` ni `.env.local`), ejecuta `npm install` y
vuelve a correr el script del paso 2. El túnel no se toca.

## Si algo falla

| Síntoma | Qué revisar |
|---|---|
| Error **502 / Bad gateway** en la dirección de internet | El sistema no está corriendo en la computadora: abre `http://localhost:3000` allí y revisa `data/registros/servidor.log`. |
| La página **no carga nada** | La computadora está apagada, dormida o sin internet; o el túnel no está *Healthy* en Cloudflare. |
| Abre, pero **los formularios dan error** desde internet | Falta o está mal `DOMINIO_REMOTO` en `.env.local` (paso 5). |
| "Demasiados intentos con contraseña equivocada" | Espera los minutos que indica. Si fue alguien de afuera, cambia la contraseña de ese usuario. |
| No llega el código por correo | Revisa spam y que el correo esté en la política de Access (paso 6). |

## Quitar el arranque automático

- Windows: `powershell -ExecutionPolicy Bypass -File scripts\windows\quitar-arranque.ps1`
- Mac: `bash scripts/mac/quitar-arranque.sh`
- El túnel se borra desde Zero Trust → *Networks* → *Tunnels*. Los datos no se tocan.
