# Servidor gratuito en Oracle Cloud (Always Free)

Para tener la demo (o el sistema de un cliente) **siempre encendida, con un link fijo y sin depender de tu
Mac**. El plan gratuito de Oracle da hasta 2 procesadores ARM y 12 GB de RAM sin costo; este sistema usa
mucho menos.

> Los nombres de los menús de Oracle cambian de vez en cuando. Si no encuentras uno exacto, busca el más
> parecido. Condiciones del plan gratuito revisadas en diciembre de 2026 (Oracle las redujo a la mitad ese año).

## 1. Crear la cuenta (lo haces tú)

1. Entra a <https://signup.cloud.oracle.com>.
2. Correo, país **Bolivia** y nombre.
3. **Región principal (home region):** elige **Brazil East (São Paulo)** o **Chile Central (Santiago)**, las
   más cercanas. **No se puede cambiar después.**
4. Te pide una tarjeta para verificar que eres una persona: hace una retención pequeña que luego devuelve.
   Mientras no pases a una cuenta de pago, **no cobra nada**.

## 2. Crear el servidor

En el panel de Oracle: **Compute → Instances → Create instance**.

| Opción | Qué poner |
|---|---|
| Name | `inventario` |
| Image | **Canonical Ubuntu 24.04** (la versión para ARM / aarch64) |
| Shape | **Ampere → VM.Standard.A1.Flex**, con **1 OCPU y 6 GB** de memoria |
| Networking | Crear una red nueva (VCN) con **subred pública** y **Assign a public IPv4 address** activado |
| Add SSH keys | **Generate a key pair for me** → **Save private key** (se descarga un archivo `.key`; guárdalo bien) |
| Boot volume | Lo que viene (50 GB; gratis hasta 200 GB) |

Clic en **Create**. En uno o dos minutos queda **Running**. Copia la **Public IP address**.

> Si sale **«Out of capacity»**, Oracle no tiene servidores ARM libres en ese momento: vuelve a intentar más
> tarde o elige otro **Availability domain** en la misma pantalla.

## 3. Abrir los puertos web

**Networking → Virtual cloud networks →** tu red **→ Security Lists → Default Security List → Add Ingress Rules**:

- Source CIDR: `0.0.0.0/0`
- IP Protocol: **TCP**
- Destination Port Range: `80,443`

## 4. Pasarme los datos

- La **IP pública** del servidor.
- Dónde quedó el archivo **`.key`** (por ejemplo, en Descargas).

Con eso me conecto al servidor e instalo todo: Node.js, el sistema, el arranque automático y el certificado
https. Queda en una dirección fija como `https://129-146-10-20.sslip.io` (con tu IP), sin comprar dominio.
Si más adelante compras un dominio, se cambia por `demo.jmsoluciones.com`.

## Lo que hace la instalación (scripts/servidor/instalar.sh)

- Instala Node.js 22 (oficial, verificando su firma de descarga), Caddy (https automático) y una memoria
  de intercambio de 2 GB.
- Copia el sistema a `/opt/inventario`, lo compila y lo deja como servicio: arranca solo al encender el
  servidor y se levanta solo si se cae.
- Opcional: carga la distribuidora farmacéutica de ejemplo con usuarios de prueba (`ACCESOS.txt` en el servidor).
- En modo demo (`MODO_DEMO=1`) los respaldos quedan ocultos para quien entra por internet.

## Cuidados

- **No te pases del plan gratuito** (2 OCPU y 12 GB entre todos tus servidores ARM): si Oracle detecta más,
  puede desactivar los servidores.
- Oracle puede **apagar servidores gratuitos que casi no se usan** por mucho tiempo. Para clientes que pagan,
  conviene un servidor pagado (Vultr, Hostinger) o pasar la cuenta de Oracle a «pago por uso» (sigue siendo
  gratis dentro de los límites, pero ya no se reclama).
- El archivo `.key` es la llave del servidor: no lo compartas ni lo subas a internet.
