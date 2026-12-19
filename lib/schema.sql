-- Esquema del Sistema de Control de Inventario
-- Reglas generales:
--   * Los importes de dinero se guardan en CENTAVOS (enteros) para evitar errores de redondeo.
--   * Las fechas se guardan en hora local con formato 'YYYY-MM-DD HH:MM:SS'.
--   * Nada se borra de verdad si tiene historial: se marca activo = 0.
--   * El stock de un producto NUNCA se edita a mano: solo cambia a través de un movimiento.

CREATE TABLE IF NOT EXISTS categorias (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  activo     INTEGER NOT NULL DEFAULT 1,
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS marcas (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  activo     INTEGER NOT NULL DEFAULT 1,
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS proveedores (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  contacto   TEXT,
  telefono   TEXT,
  email      TEXT,
  direccion  TEXT,
  notas      TEXT,
  activo     INTEGER NOT NULL DEFAULT 1,
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Módulo de tallas y colores: agrupa los productos que son la misma prenda en distinta talla o color.
-- Cada talla/color es un producto normal (con su código, stock y movimientos); el grupo solo los junta.
CREATE TABLE IF NOT EXISTS grupos_variantes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT    NOT NULL,              -- nombre de la prenda sin talla ni color: «Polera básica»
  codigo     TEXT    NOT NULL,              -- base de los códigos de cada talla/color: POL01 → POL01-M-NEG
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS productos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo          TEXT    NOT NULL UNIQUE COLLATE NOCASE,  -- SKU interno
  codigo_barras   TEXT    UNIQUE,
  nombre          TEXT    NOT NULL,
  descripcion     TEXT,
  marca_id        INTEGER REFERENCES marcas(id),
  modelo          TEXT,
  categoria_id    INTEGER REFERENCES categorias(id),
  proveedor_id    INTEGER REFERENCES proveedores(id),
  unidad          TEXT    NOT NULL DEFAULT 'unidad',       -- unidad, caja, metro, kilo...
  largo           REAL,
  ancho           REAL,
  alto            REAL,
  unidad_medida   TEXT    NOT NULL DEFAULT 'cm',           -- cm, mm, m, pulg
  color           TEXT,
  talla           TEXT,                                    -- módulo de tallas y colores (ropa, calzado)
  grupo_id        INTEGER REFERENCES grupos_variantes(id), -- prendas del mismo modelo (tallas/colores)
  material        TEXT,
  peso            REAL,                                    -- en kg
  precio_costo    INTEGER NOT NULL DEFAULT 0,              -- centavos
  precio_venta    INTEGER NOT NULL DEFAULT 0,              -- centavos
  stock           REAL    NOT NULL DEFAULT 0 CHECK (stock >= 0),
  stock_minimo    REAL    NOT NULL DEFAULT 0,
  ubicacion       TEXT,
  controla_vencimiento INTEGER NOT NULL DEFAULT 0,         -- 1 = se lleva por lotes con fecha de vencimiento
  imagen          TEXT,                                    -- reservado para la fase 3
  activo          INTEGER NOT NULL DEFAULT 1,
  creado_en       TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  actualizado_en  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_productos_nombre    ON productos(nombre);
CREATE INDEX IF NOT EXISTS idx_productos_categoria ON productos(categoria_id);
CREATE INDEX IF NOT EXISTS idx_productos_marca     ON productos(marca_id);

-- Venta: encabezado
CREATE TABLE IF NOT EXISTS ventas (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente      TEXT,
  metodo_pago  TEXT    NOT NULL DEFAULT 'efectivo'
               CHECK (metodo_pago IN ('efectivo', 'tarjeta', 'transferencia', 'otro', 'credito')),
  subtotal     INTEGER NOT NULL,          -- centavos
  descuento    INTEGER NOT NULL DEFAULT 0, -- centavos
  total        INTEGER NOT NULL,          -- centavos
  pago_con     INTEGER,                   -- centavos (efectivo recibido, opcional)
  nota         TEXT,
  estado       TEXT    NOT NULL DEFAULT 'completada' CHECK (estado IN ('completada', 'cancelada')),
  creado_en    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Venta: renglones (precio y costo se congelan al momento de vender)
CREATE TABLE IF NOT EXISTS venta_detalle (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  venta_id         INTEGER NOT NULL REFERENCES ventas(id),
  producto_id      INTEGER NOT NULL REFERENCES productos(id),
  cantidad         REAL    NOT NULL CHECK (cantidad > 0),
  precio_unitario  INTEGER NOT NULL,
  costo_unitario   INTEGER NOT NULL,
  subtotal         INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_venta_detalle_venta ON venta_detalle(venta_id);

-- Entrada de mercancía (compra / reabastecimiento): encabezado
CREATE TABLE IF NOT EXISTS entradas (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  proveedor_id  INTEGER REFERENCES proveedores(id),
  referencia    TEXT,                   -- número de factura o remisión
  total         INTEGER NOT NULL DEFAULT 0, -- centavos
  nota          TEXT,
  creado_en     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS entrada_detalle (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  entrada_id      INTEGER NOT NULL REFERENCES entradas(id),
  producto_id     INTEGER NOT NULL REFERENCES productos(id),
  cantidad        REAL    NOT NULL CHECK (cantidad > 0),
  costo_unitario  INTEGER NOT NULL,
  subtotal        INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entrada_detalle_entrada ON entrada_detalle(entrada_id);

-- Historial: cada cambio de stock queda registrado aquí
CREATE TABLE IF NOT EXISTS movimientos (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id      INTEGER NOT NULL REFERENCES productos(id),
  tipo             TEXT    NOT NULL CHECK (tipo IN ('entrada', 'venta', 'ajuste', 'devolucion', 'traspaso')),
  cantidad         REAL    NOT NULL,   -- positivo suma al stock, negativo resta
  stock_anterior   REAL    NOT NULL,
  stock_resultante REAL    NOT NULL,
  venta_id         INTEGER REFERENCES ventas(id),
  entrada_id       INTEGER REFERENCES entradas(id),
  ajuste_id        INTEGER REFERENCES ajustes(id),       -- fase 2 (en bases antiguas se agrega en lib/db.ts)
  devolucion_id    INTEGER REFERENCES devoluciones(id),  -- fase 2
  nota             TEXT,
  usuario          TEXT,               -- se llenará cuando existan usuarios (fase 3)
  creado_en        TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  sucursal_id      INTEGER NOT NULL DEFAULT 1 REFERENCES sucursales(id), -- dónde cambió el stock
  traspaso_id      INTEGER REFERENCES traspasos(id)
);
-- stock_anterior y stock_resultante son los de esa sucursal. En bases antiguas, lib/db.ts rehace esta
-- tabla con esta misma definición (la lee de aquí) para agregar el tipo 'traspaso'.

CREATE INDEX IF NOT EXISTS idx_movimientos_producto ON movimientos(producto_id);
CREATE INDEX IF NOT EXISTS idx_movimientos_fecha    ON movimientos(creado_en);

-- ---------- Fase 2 ----------

-- Ajuste de inventario: corrige el stock cuando no coincide con lo que hay de verdad
-- (conteo físico, roturas, pérdidas, uso interno...).
CREATE TABLE IF NOT EXISTS ajustes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  motivo     TEXT    NOT NULL,
  nota       TEXT,
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS ajuste_detalle (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ajuste_id       INTEGER NOT NULL REFERENCES ajustes(id),
  producto_id     INTEGER NOT NULL REFERENCES productos(id),
  stock_anterior  REAL    NOT NULL,
  stock_nuevo     REAL    NOT NULL,
  diferencia      REAL    NOT NULL,   -- positivo = sobró, negativo = faltó
  costo_unitario  INTEGER NOT NULL    -- centavos, para valorizar la diferencia
);

CREATE INDEX IF NOT EXISTS idx_ajuste_detalle_ajuste ON ajuste_detalle(ajuste_id);

-- Devolución de una venta (total o parcial)
CREATE TABLE IF NOT EXISTS devoluciones (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  venta_id   INTEGER NOT NULL REFERENCES ventas(id),
  motivo     TEXT    NOT NULL,
  nota       TEXT,
  total      INTEGER NOT NULL,        -- centavos devueltos al cliente
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS devolucion_detalle (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  devolucion_id     INTEGER NOT NULL REFERENCES devoluciones(id),
  venta_detalle_id  INTEGER NOT NULL REFERENCES venta_detalle(id),
  producto_id       INTEGER NOT NULL REFERENCES productos(id),
  cantidad          REAL    NOT NULL CHECK (cantidad > 0),
  importe           INTEGER NOT NULL,  -- centavos devueltos por este renglón (ya con el descuento prorrateado)
  costo_unitario    INTEGER NOT NULL,  -- el costo congelado en la venta
  reingresa         INTEGER NOT NULL DEFAULT 1  -- 1 = vuelve al stock, 0 = dañado (no vuelve)
);

CREATE INDEX IF NOT EXISTS idx_devoluciones_venta ON devoluciones(venta_id);
CREATE INDEX IF NOT EXISTS idx_devolucion_detalle_dev ON devolucion_detalle(devolucion_id);

-- ---------- Fase 3 ----------

-- Usuarios del sistema. rol: 'admin' (todo) o 'vendedor' (vender, devoluciones, consultar).
CREATE TABLE IF NOT EXISTS usuarios (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre         TEXT    NOT NULL,
  usuario        TEXT    NOT NULL UNIQUE COLLATE NOCASE,   -- nombre para iniciar sesión
  clave_hash     TEXT    NOT NULL,                         -- scrypt, nunca la contraseña en texto
  rol            TEXT    NOT NULL DEFAULT 'vendedor' CHECK (rol IN ('admin', 'vendedor')),
  activo         INTEGER NOT NULL DEFAULT 1,
  ultimo_acceso  TEXT,
  creado_en      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Sesiones abiertas. Se guarda el hash del token de la cookie, no el token.
CREATE TABLE IF NOT EXISTS sesiones (
  id          TEXT    PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id),
  creado_en   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  expira_en   TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sesiones_usuario ON sesiones(usuario_id);

-- Datos del negocio que se pueden cambiar desde la pantalla Configuración (nombre, dirección, ticket...).
CREATE TABLE IF NOT EXISTS configuracion (
  clave  TEXT PRIMARY KEY,
  valor  TEXT
);

-- ---------- Caja ----------

-- Turno de caja: se abre con el efectivo inicial (para dar cambio) y se cierra contando el efectivo.
-- Solo puede haber una caja abierta a la vez. Las ventas y devoluciones guardan su caja_id
-- (la columna se agrega en lib/db.ts).
CREATE TABLE IF NOT EXISTS cajas (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  estado             TEXT    NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'cerrada')),
  abierta_por        INTEGER NOT NULL REFERENCES usuarios(id),
  abierta_en         TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  monto_inicial      INTEGER NOT NULL DEFAULT 0,   -- centavos
  cerrada_por        INTEGER REFERENCES usuarios(id),
  cerrada_en         TEXT,
  efectivo_esperado  INTEGER,                      -- centavos, calculado al cerrar
  efectivo_contado   INTEGER,                      -- centavos, lo que se contó
  diferencia         INTEGER,                      -- contado - esperado (negativo = faltante)
  resumen            TEXT,                         -- JSON con los totales al momento del cierre
  nota_cierre        TEXT
);

-- Una sola caja abierta por sucursal: el índice idx_caja_abierta_sucursal se crea en lib/db.ts
-- (la columna sucursal_id se agrega ahí en bases antiguas).

-- Entradas y salidas de efectivo que no son ventas (pago a un proveedor, retiro del dueño, cambio extra...).
CREATE TABLE IF NOT EXISTS caja_movimientos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  caja_id     INTEGER NOT NULL REFERENCES cajas(id),
  tipo        TEXT    NOT NULL CHECK (tipo IN ('ingreso', 'retiro')),
  monto       INTEGER NOT NULL CHECK (monto > 0),  -- centavos
  motivo      TEXT    NOT NULL,
  usuario_id  INTEGER REFERENCES usuarios(id),
  creado_en   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_caja_movimientos_caja ON caja_movimientos(caja_id);

-- ---------- Acceso desde internet ----------

-- Contraseñas equivocadas por usuario ('u:ana') y por IP de internet ('ip:1.2.3.4').
-- Si son demasiadas, se bloquea por un rato (ver lib/acceso.ts).
CREATE TABLE IF NOT EXISTS intentos_acceso (
  clave            TEXT    PRIMARY KEY,
  fallos           INTEGER NOT NULL DEFAULT 0,
  bloqueado_hasta  TEXT,
  actualizado_en   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- ---------- Clientes, crédito y cotizaciones ----------

-- Clientes registrados (por ejemplo, farmacias que compran a una distribuidora).
-- Las ventas guardan cliente_id, vence_en y cotizacion_id (las columnas se agregan en lib/db.ts).
CREATE TABLE IF NOT EXISTS clientes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre          TEXT    NOT NULL,                  -- razón social o nombre
  documento       TEXT,                              -- NIT o CI
  contacto        TEXT,                              -- persona de contacto
  telefono        TEXT,
  email           TEXT,
  direccion       TEXT,
  credito         INTEGER NOT NULL DEFAULT 0,        -- 1 = puede comprar a crédito
  limite_credito  INTEGER,                           -- centavos; NULL = sin límite
  dias_credito    INTEGER NOT NULL DEFAULT 30,       -- plazo para pagar cada venta a crédito
  notas           TEXT,
  activo          INTEGER NOT NULL DEFAULT 1,
  creado_en       TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_clientes_nombre ON clientes(nombre);

-- Pagos que hacen los clientes de lo que compraron a crédito. Entran a la caja abierta.
CREATE TABLE IF NOT EXISTS cobros (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id   INTEGER NOT NULL REFERENCES clientes(id),
  monto        INTEGER NOT NULL CHECK (monto > 0),   -- centavos
  metodo_pago  TEXT    NOT NULL CHECK (metodo_pago IN ('efectivo', 'tarjeta', 'transferencia', 'otro')),
  nota         TEXT,
  estado       TEXT    NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'anulado')),
  caja_id      INTEGER REFERENCES cajas(id),
  usuario_id   INTEGER REFERENCES usuarios(id),
  creado_en    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_cobros_cliente ON cobros(cliente_id);
CREATE INDEX IF NOT EXISTS idx_cobros_caja ON cobros(caja_id);

-- Cotizaciones (proformas): no mueven stock. Al aceptarse se convierten en una venta.
CREATE TABLE IF NOT EXISTS cotizaciones (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id      INTEGER REFERENCES clientes(id),
  cliente_nombre  TEXT,                              -- si el cliente no está registrado
  validez_dias    INTEGER NOT NULL DEFAULT 15,
  subtotal        INTEGER NOT NULL,                  -- centavos
  descuento       INTEGER NOT NULL DEFAULT 0,
  total           INTEGER NOT NULL,
  nota            TEXT,                              -- condiciones, forma de entrega, etc.
  estado          TEXT    NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'vendida', 'anulada')),
  venta_id        INTEGER REFERENCES ventas(id),     -- la venta en que se convirtió
  usuario_id      INTEGER REFERENCES usuarios(id),
  creado_en       TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS cotizacion_detalle (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  cotizacion_id    INTEGER NOT NULL REFERENCES cotizaciones(id),
  producto_id      INTEGER NOT NULL REFERENCES productos(id),
  cantidad         REAL    NOT NULL CHECK (cantidad > 0),
  precio_unitario  INTEGER NOT NULL,
  subtotal         INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cotizacion_detalle ON cotizacion_detalle(cotizacion_id);

-- ---------- Sucursales ----------

-- Locales del negocio. Siempre existe la 1 («Principal»): sin el módulo de sucursales todo va ahí.
CREATE TABLE IF NOT EXISTS sucursales (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  direccion  TEXT,
  telefono   TEXT,
  activo     INTEGER NOT NULL DEFAULT 1,
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
INSERT OR IGNORE INTO sucursales (id, nombre) VALUES (1, 'Principal');

-- Stock de cada producto en cada sucursal. productos.stock es la suma de todas (lo mantiene
-- registrarMovimiento en lib/db.ts, el único lugar que cambia el stock).
CREATE TABLE IF NOT EXISTS existencias (
  producto_id  INTEGER NOT NULL REFERENCES productos(id),
  sucursal_id  INTEGER NOT NULL REFERENCES sucursales(id),
  stock        REAL    NOT NULL DEFAULT 0 CHECK (stock >= 0),
  PRIMARY KEY (producto_id, sucursal_id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_existencias_sucursal ON existencias(sucursal_id);

-- Traspaso de mercadería entre sucursales: sale del origen al enviarlo y entra al destino cuando
-- este confirma lo que llegó. Lo que no llega queda como faltante del traspaso.
CREATE TABLE IF NOT EXISTS traspasos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  origen_id       INTEGER NOT NULL REFERENCES sucursales(id),
  destino_id      INTEGER NOT NULL REFERENCES sucursales(id),
  estado          TEXT    NOT NULL DEFAULT 'en_camino' CHECK (estado IN ('en_camino', 'recibido', 'anulado')),
  nota            TEXT,
  enviado_por     INTEGER REFERENCES usuarios(id),
  creado_en       TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  recibido_por    INTEGER REFERENCES usuarios(id),
  recibido_en     TEXT,
  nota_recepcion  TEXT,
  CHECK (origen_id <> destino_id)
);

CREATE INDEX IF NOT EXISTS idx_traspasos_estado ON traspasos(estado);

CREATE TABLE IF NOT EXISTS traspaso_detalle (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  traspaso_id  INTEGER NOT NULL REFERENCES traspasos(id),
  producto_id  INTEGER NOT NULL REFERENCES productos(id),
  enviado      REAL    NOT NULL CHECK (enviado > 0),
  recibido     REAL    CHECK (recibido >= 0)   -- se llena al recibir
);

CREATE INDEX IF NOT EXISTS idx_traspaso_detalle ON traspaso_detalle(traspaso_id);

-- ---------- Lotes y vencimientos (farmacia) ----------

-- Lotes de los productos que controlan vencimiento, en cada sucursal. La suma de los lotes de un
-- producto en una sucursal es su stock ahí (tabla existencias); lo mantiene registrarMovimiento.
-- Un lote sin código ni fecha («sin fecha») guarda lo que entró sin datos de lote.
CREATE TABLE IF NOT EXISTS lotes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id  INTEGER NOT NULL REFERENCES productos(id),
  sucursal_id  INTEGER NOT NULL REFERENCES sucursales(id),
  codigo       TEXT,                                 -- número de lote del fabricante
  vence_en     TEXT,                                 -- YYYY-MM-DD: último día en que se puede vender
  stock        REAL    NOT NULL DEFAULT 0 CHECK (stock >= 0),
  creado_en    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_lotes_producto ON lotes(producto_id, sucursal_id);
CREATE INDEX IF NOT EXISTS idx_lotes_vence ON lotes(vence_en);

-- De qué lotes salió (o a cuáles entró) cada movimiento de stock: permite devolver al mismo lote.
CREATE TABLE IF NOT EXISTS movimiento_lotes (
  movimiento_id  INTEGER NOT NULL REFERENCES movimientos(id),
  lote_id        INTEGER NOT NULL REFERENCES lotes(id),
  cantidad       REAL    NOT NULL,                   -- positivo entró al lote, negativo salió
  PRIMARY KEY (movimiento_id, lote_id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_movimiento_lotes_lote ON movimiento_lotes(lote_id);
