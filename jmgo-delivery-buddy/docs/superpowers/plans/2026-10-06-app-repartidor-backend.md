# App repartidor — backend

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Exponer `/api/app-repartidor` en `miaumiau-backend` para la jornada, los pedidos del día, la entrega con código y foto, los puntos y la espera al Call Center.

**Architecture:** La lógica pura vive en `domain.js` y se prueba con Jest sin base de datos. `service.js` habla con Sequelize. Las rutas solo traducen HTTP. El código de 6 dígitos se escribe al crear el `RutaPedido`.

**Tech Stack:** Node.js, Express, Sequelize, MySQL, Jest, multer.

## Global Constraints

- Módulo nuevo `/api/app-repartidor`. El login sigue siendo `POST /api/repartidores/login` con `authenticateRepartidor`.
- Atender es `PATCH /api/notificaciones/:id/marcar-leida`. El poll cada 3 segundos lo hace el front; el backend no auto-atiende.
- `pedidos.codigo_entrega` se llena al crear el `RutaPedido` si es null. Ninguna respuesta de este módulo lo incluye ni incluye `cliente.telefono`.
- `en_ubicacion` no se agrega al enum. Llegar pone `estado_entrega = en_camino` y `llego_en`.
- `no_entregado` en `Pedido` y `fallido` en `RutaPedido`.
- Puntos: 10 por `entregado`. Meta diaria: 8. Zona: `City.timezone` o `America/Mexico_City`. Semana lunes a domingo.
- Logros: `primera_entrega`, `ruta_rapida`, `cien_puntos`, `racha_cinco_dias`, `heroe_cien_entregas`.
- Efectivo no pide foto. Transferencia y mixto sí. Mixto suma el total. Caja pide foto.
- Cambiar la carga en `esperando_call_center` responde 409, guarda las líneas, cancela la notificación y deja la jornada en `borrador`.
- `cerrada` no oculta pedidos nuevos.
- Pruebas con Jest y modelos simulados. Repo de trabajo: `miaumiau-backend`.

---

### Task 1: Reglas puras

**Files:**
- Create: `src/modules/app-repartidor/domain.js`
- Test: `src/modules/app-repartidor/domain.test.js`

**Interfaces:**
- Consumes: nada
- Produces: `buildDeliveryCode()`, `codesMatch(stored, typed)`, `applyLoadChange({ estado, changed })`, `checkInOpens({ leida, vigente, estadoSolicitud })`, `canListOrders(estadoJornada)`, `validatePayment({ metodo, total, efectivo, transferencia, hasPhoto })`, `validateStock({ carga, entregado, items })`, `nextPoints(saldo)`, `evaluateLogros({ totalEntregas, entregasHoy, saldo, rachaDias })`, `emptyLogros()`, `stripPhone(cliente)`, `dayKey(date, timeZone)`, `LOGRO_CODES`, `META_DIARIA`, `PUNTOS_POR_ENTREGA`

- [ ] **Step 1: Write the failing test**

Create `src/modules/app-repartidor/domain.test.js`:

```js
const {
  buildDeliveryCode,
  codesMatch,
  applyLoadChange,
  checkInOpens,
  canListOrders,
  validatePayment,
  validateStock,
  nextPoints,
  evaluateLogros,
  stripPhone,
  dayKey,
  META_DIARIA,
  PUNTOS_POR_ENTREGA,
} = require('./domain');

describe('domain app-repartidor', () => {
  test('el código tiene 6 dígitos', () => {
    expect(buildDeliveryCode()).toMatch(/^\d{6}$/);
  });

  test('codesMatch no filtra el código guardado', () => {
    expect(codesMatch('482193', '482193')).toBe(true);
    expect(codesMatch('482193', '000000')).toBe(false);
    expect(codesMatch('482193', '48219')).toBe(false);
  });

  test('cambiar la carga en espera cancela y vuelve a borrador', () => {
    expect(applyLoadChange({ estado: 'esperando_call_center', changed: true })).toEqual({
      statusCode: 409,
      estado: 'borrador',
      cancelarSolicitud: true,
    });
    expect(applyLoadChange({ estado: 'validada', changed: true }).estado).toBe('borrador');
    expect(applyLoadChange({ estado: 'borrador', changed: true }).statusCode).toBe(200);
  });

  test('el check-in solo abre con la notificación vigente leída', () => {
    expect(checkInOpens({ leida: true, vigente: true, estadoSolicitud: 'abierta' })).toBe(true);
    expect(checkInOpens({ leida: true, vigente: true, estadoSolicitud: 'cancelada' })).toBe(false);
    expect(checkInOpens({ leida: false, vigente: true, estadoSolicitud: 'abierta' })).toBe(false);
  });

  test('la lista exige jornada validada o cerrada', () => {
    expect(canListOrders('validada')).toBe(true);
    expect(canListOrders('cerrada')).toBe(true);
    expect(canListOrders('borrador')).toBe(false);
  });

  test('el pago mixto y la foto', () => {
    expect(validatePayment({ metodo: 'efectivo', total: 100, efectivo: 100, transferencia: 0, hasPhoto: false }).ok).toBe(true);
    expect(validatePayment({ metodo: 'transferencia', total: 100, efectivo: 0, transferencia: 100, hasPhoto: false }).ok).toBe(false);
    expect(validatePayment({ metodo: 'mixto', total: 100, efectivo: 40, transferencia: 50, hasPhoto: true }).ok).toBe(false);
    expect(validatePayment({ metodo: 'mixto', total: 100, efectivo: 40, transferencia: 60, hasPhoto: true }).ok).toBe(true);
  });

  test('el stock no pasa de la carga validada', () => {
    const result = validateStock({
      carga: [{ nombre: 'Arena 20 kg', cantidad: 2 }],
      entregado: [{ nombre: 'Arena 20 kg', cantidad: 1 }],
      items: [{ nombre: 'Arena 20 kg', cantidad: 2 }],
    });
    expect(result.ok).toBe(false);
  });

  test('puntos y logros', () => {
    expect(META_DIARIA).toBe(8);
    expect(PUNTOS_POR_ENTREGA).toBe(10);
    expect(nextPoints(320)).toEqual({ puntos: 10, saldo: 330 });
    const logros = evaluateLogros({ totalEntregas: 1, entregasHoy: 1, saldo: 10, rachaDias: 1 });
    expect(logros).toContain('primera_entrega');
    expect(logros).not.toContain('ruta_rapida');
  });

  test('stripPhone quita el teléfono', () => {
    expect(stripPhone({ nombre_completo: 'María', telefono: '618' })).toEqual({ nombre_completo: 'María' });
  });

  test('dayKey usa la zona horaria', () => {
    expect(dayKey(new Date('2026-10-07T05:30:00.000Z'), 'America/Mexico_City')).toBe('2026-10-06');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run from `miaumiau-backend`: `npx jest src/modules/app-repartidor/domain.test.js --no-coverage`
Expected: FAIL, cannot find module `./domain`

- [ ] **Step 3: Write minimal implementation**

Create `src/modules/app-repartidor/domain.js`:

```js
const crypto = require('crypto');

const META_DIARIA = 8;
const PUNTOS_POR_ENTREGA = 10;
const LOGRO_CODES = ['primera_entrega', 'ruta_rapida', 'cien_puntos', 'racha_cinco_dias', 'heroe_cien_entregas'];

function buildDeliveryCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function codesMatch(stored, typed) {
  const a = String(stored || '');
  const b = String(typed || '').replace(/\D/g, '').slice(0, 6);
  if (a.length !== 6 || b.length !== 6) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function applyLoadChange({ estado, changed }) {
  if (!changed) return { statusCode: 200, estado, cancelarSolicitud: false };
  if (estado === 'esperando_call_center') {
    return { statusCode: 409, estado: 'borrador', cancelarSolicitud: true };
  }
  if (estado === 'validada' || estado === 'cerrada') {
    return { statusCode: 200, estado: 'borrador', cancelarSolicitud: false };
  }
  return { statusCode: 200, estado: 'borrador', cancelarSolicitud: false };
}

function checkInOpens({ leida, vigente, estadoSolicitud }) {
  return Boolean(leida && vigente && estadoSolicitud === 'abierta');
}

function canListOrders(estadoJornada) {
  return estadoJornada === 'validada' || estadoJornada === 'cerrada';
}

function validatePayment({ metodo, total, efectivo, transferencia, hasPhoto }) {
  const cash = Number(efectivo) || 0;
  const wire = Number(transferencia) || 0;
  const due = Number(total) || 0;
  if (metodo === 'efectivo') {
    return { ok: cash === due, message: 'El efectivo debe cubrir el total' };
  }
  if (metodo === 'transferencia') {
    if (!hasPhoto) return { ok: false, message: 'La transferencia requiere foto del comprobante' };
    return { ok: wire === due, message: 'La transferencia debe cubrir el total' };
  }
  if (metodo === 'mixto') {
    if (!hasPhoto) return { ok: false, message: 'El pago mixto requiere foto del comprobante' };
    return { ok: cash > 0 && wire > 0 && cash + wire === due, message: 'Efectivo más transferencia debe ser el total' };
  }
  return { ok: false, message: 'Método de pago inválido' };
}

function validateStock({ carga, entregado, items }) {
  const restante = new Map();
  for (const line of carga) restante.set(line.nombre, Number(line.cantidad) || 0);
  for (const line of entregado) {
    restante.set(line.nombre, (restante.get(line.nombre) || 0) - (Number(line.cantidad) || 0));
  }
  for (const line of items) {
    const left = restante.get(line.nombre) || 0;
    if ((Number(line.cantidad) || 0) > left) {
      return { ok: false, message: `No hay suficiente carga de ${line.nombre}` };
    }
  }
  return { ok: true };
}

function nextPoints(saldo) {
  return { puntos: PUNTOS_POR_ENTREGA, saldo: (Number(saldo) || 0) + PUNTOS_POR_ENTREGA };
}

function evaluateLogros({ totalEntregas, entregasHoy, saldo, rachaDias }) {
  const unlocked = [];
  if (totalEntregas >= 1) unlocked.push('primera_entrega');
  if (entregasHoy >= 5) unlocked.push('ruta_rapida');
  if (saldo >= 100) unlocked.push('cien_puntos');
  if (rachaDias >= 5) unlocked.push('racha_cinco_dias');
  if (totalEntregas >= 100) unlocked.push('heroe_cien_entregas');
  return unlocked;
}

function emptyLogros() {
  return LOGRO_CODES.map((codigo) => ({ codigo, desbloqueado_en: null }));
}

function stripPhone(cliente) {
  if (!cliente) return null;
  const { telefono, ...rest } = cliente;
  return rest;
}

function dayKey(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

module.exports = {
  META_DIARIA,
  PUNTOS_POR_ENTREGA,
  LOGRO_CODES,
  buildDeliveryCode,
  codesMatch,
  applyLoadChange,
  checkInOpens,
  canListOrders,
  validatePayment,
  validateStock,
  nextPoints,
  evaluateLogros,
  emptyLogros,
  stripPhone,
  dayKey,
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest src/modules/app-repartidor/domain.test.js --no-coverage`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/app-repartidor/domain.js src/modules/app-repartidor/domain.test.js
git commit -m "Add pure rules for the driver app."
```

---

### Task 2: Tablas y modelos

**Files:**
- Create: `migrations/20261006210001-app-repartidor.js`
- Create: `src/models/JornadaRepartidor.js`
- Create: `src/models/JornadaCarga.js`
- Create: `src/models/CobroEntrega.js`
- Create: `src/models/RepartidorPuntosMovimiento.js`
- Create: `src/models/RepartidorLogro.js`
- Modify: `src/models/Pedido.js` (campo `codigo_entrega` después de `numero_pedido`)
- Modify: `src/models/RutaPedido.js` (campos `llego_en` y `codigo_validado_en` después de `fecha_entrega_real`)
- Modify: `src/models/index.js`

**Interfaces:**
- Consumes: tablas `repartidores`, `pedidos`, `notificaciones`, `inventarios`
- Produces: modelos `JornadaRepartidor`, `JornadaCarga`, `CobroEntrega`, `RepartidorPuntosMovimiento`, `RepartidorLogro`. Asociaciones `repartidor.jornadas`, `jornada.cargas`, `jornada.notificacion_check_in`, `pedido.cobro_entrega`, `repartidor.puntos_movimientos`, `repartidor.logros`.

- [ ] **Step 1: Write the migration**

`migrations/20261006210001-app-repartidor.js` must:

- `addColumn` `pedidos.codigo_entrega` `STRING(6)` nullable.
- `addColumn` `rutas_pedidos.llego_en` `DATE` nullable.
- `addColumn` `rutas_pedidos.codigo_validado_en` `DATE` nullable.
- `createTable` `jornadas_repartidor` with `id`, `fkid_repartidor` FK `repartidores`, `fecha` `DATEONLY`, `estado` ENUM `borrador|esperando_call_center|validada|cerrada` default `borrador`, `fkid_notificacion` FK `notificaciones` nullable `onDelete: SET NULL`, `efectivo_a_depositar` `DECIMAL(10,2)` default 0, `comprobante_deposito_path` `STRING(255)` nullable, `cerrada_en` `DATE` nullable, `created_at`, `updated_at`. Unique index `['fkid_repartidor', 'fecha']`.
- `createTable` `jornada_cargas` with `id`, `fkid_jornada` FK cascade, `nombre` `STRING(150)`, `fkid_producto` FK `inventarios` nullable, `cantidad` INTEGER, `precio_unitario` `DECIMAL(10,2)`, `es_extra` BOOLEAN default false, timestamps.
- `createTable` `cobros_entrega` with `id`, `fkid_pedido` unique FK, `fkid_repartidor` FK, `metodo` ENUM `efectivo|transferencia|mixto`, `monto_efectivo` decimal, `monto_transferencia` decimal, `comprobante_path` string nullable, timestamps.
- `createTable` `repartidor_puntos_movimientos` with `id`, `fkid_repartidor` FK, `puntos` INTEGER, `saldo_posterior` INTEGER, `fkid_pedido` unique FK, `created_at`.
- `createTable` `repartidor_logros` with `id`, `fkid_repartidor` FK, `codigo` `STRING(40)`, `desbloqueado_en` DATE, timestamps. Unique `['fkid_repartidor', 'codigo']`.
- `down` drops the new tables and removes the three columns.

- [ ] **Step 2: Add the fields on the existing models**

In `Pedido.js`, after `numero_pedido`:

```js
codigo_entrega: {
  type: DataTypes.STRING(6),
  allowNull: true
},
```

In `RutaPedido.js`, after `fecha_entrega_real`:

```js
llego_en: {
  type: DataTypes.DATE,
  allowNull: true
},
codigo_validado_en: {
  type: DataTypes.DATE,
  allowNull: true
},
```

- [ ] **Step 3: Add the five model files**

Each file exports `(sequelize, DataTypes) => Model` with `tableName` and `underscored: true` only if the existing models use `created_at`. Match `ClientePuntosMovimiento`: `timestamps: true` and `createdAt: 'created_at', updatedAt: 'updated_at'` where the migration created both. `RepartidorPuntosMovimiento` has only `created_at` (`updatedAt: false`).

`JornadaRepartidor.estado` uses the same ENUM as the migration.

- [ ] **Step 4: Register models and associations in `src/models/index.js`**

Require the five files, add them to `models`, then:

```js
models.Repartidor.hasMany(models.JornadaRepartidor, { foreignKey: 'fkid_repartidor', as: 'jornadas' });
models.JornadaRepartidor.belongsTo(models.Repartidor, { foreignKey: 'fkid_repartidor', as: 'repartidor' });
models.JornadaRepartidor.belongsTo(models.Notificacion, { foreignKey: 'fkid_notificacion', as: 'notificacion_check_in' });
models.JornadaRepartidor.hasMany(models.JornadaCarga, { foreignKey: 'fkid_jornada', as: 'cargas' });
models.JornadaCarga.belongsTo(models.JornadaRepartidor, { foreignKey: 'fkid_jornada', as: 'jornada' });
models.Pedido.hasOne(models.CobroEntrega, { foreignKey: 'fkid_pedido', as: 'cobro_entrega' });
models.CobroEntrega.belongsTo(models.Pedido, { foreignKey: 'fkid_pedido', as: 'pedido' });
models.Repartidor.hasMany(models.RepartidorPuntosMovimiento, { foreignKey: 'fkid_repartidor', as: 'puntos_movimientos' });
models.Repartidor.hasMany(models.RepartidorLogro, { foreignKey: 'fkid_repartidor', as: 'logros' });
```

- [ ] **Step 5: Migrate and commit**

Run: `npx sequelize-cli db:migrate`
Expected: migration `20261006210001-app-repartidor` applied.

```bash
git add migrations/20261006210001-app-repartidor.js src/models
git commit -m "Add driver-app tables for load, receipts, and points."
```

---

### Task 3: Código al asignar la ruta y fotos

**Files:**
- Create: `src/modules/app-repartidor/assignCode.js`
- Modify: `src/modules/rutas/controller.js` (el `RutaPedido.create` cerca de la línea 741)
- Modify: `src/utils/uploadImages.js`

**Interfaces:**
- Consumes: `buildDeliveryCode` de `domain.js`, `Pedido`
- Produces: `ensureDeliveryCode(pedido)` guarda `codigo_entrega` solo si es null. `uploadComprobantes` multer de una imagen, carpeta `uploads/comprobantes`.

- [ ] **Step 1: Write `assignCode.js`**

```js
const { buildDeliveryCode } = require('./domain');

async function ensureDeliveryCode(pedido) {
  if (!pedido || pedido.codigo_entrega) return pedido;
  pedido.codigo_entrega = buildDeliveryCode();
  await pedido.save();
  return pedido;
}

module.exports = { ensureDeliveryCode };
```

- [ ] **Step 2: Call it after each successful `RutaPedido.create` in `rutas/controller.js`**

Inside the `for` loop, after `rutaPedidos.push(rutaPedido)`:

```js
const pedidoAsignado = await Pedido.findByPk(pedido.fkid_pedido);
await ensureDeliveryCode(pedidoAsignado);
```

`Pedido` is already required by that controller. Add `const { ensureDeliveryCode } = require('../app-repartidor/assignCode');`.

- [ ] **Step 3: Add the upload folder**

In `uploadImages.js`, add `COMPROBANTES_DIR`, include it in `getStorage` `dirMap`, `ensureUploadsDirs`, and export `uploadComprobantes = multer({ storage: getStorage('comprobantes'), limits: { fileSize: MAX_SIZE }, fileFilter })`.

- [ ] **Step 4: Commit**

```bash
git add src/modules/app-repartidor/assignCode.js src/modules/rutas/controller.js src/utils/uploadImages.js
git commit -m "Generate the delivery code when an order joins a route."
```

---

### Task 4: Servicio y HTTP

**Files:**
- Create: `src/modules/app-repartidor/service.js`
- Create: `src/modules/app-repartidor/service.test.js`
- Create: `src/modules/app-repartidor/controller.js`
- Create: `src/modules/app-repartidor/routes.js`
- Modify: `src/app.js` (CORS allowlist y `app.use`)

**Interfaces:**
- Consumes: domain, modelos, `uploadComprobantes`, `authenticateRepartidor`
- Produces: handlers montados en `/api/app-repartidor` con las rutas del spec. Errores `{ success: false, message, status }` lanzados como `Object.assign(new Error(message), { status })`.

- [ ] **Step 1: Write the failing service test**

`service.test.js` mockea `../models` no: el servicio recibe `deps` para no acoplar el test al singleton. Prueba `replaceCarga` y `leerSolicitud` con dobles:

```js
const { replaceCarga, leerSolicitud } = require('./service');

test('replaceCarga en espera cancela la notificación y responde 409', async () => {
  const updates = [];
  const jornada = {
    id: 1,
    estado: 'esperando_call_center',
    fkid_notificacion: 9,
    cargas: [{ nombre: 'Arena', cantidad: 1, precio_unitario: 10, es_extra: false }],
    update: async (data) => Object.assign(jornada, data),
  };
  const notificacion = { id: 9, leida: false, datos: { estado_solicitud: 'abierta' }, update: async (data) => updates.push(data) };
  const result = await replaceCarga({
    jornada,
    lineas: [{ nombre: 'Arena', cantidad: 2, precio_unitario: 10, es_extra: false }],
    notificacion,
    replaceLineas: async () => {},
  });
  expect(result.statusCode).toBe(409);
  expect(jornada.estado).toBe('borrador');
  expect(updates[0].leida).toBe(true);
  expect(updates[0].datos.estado_solicitud).toBe('cancelada');
});

test('leerSolicitud valida la jornada solo si la notificación vigente está leída', async () => {
  const jornada = { id: 3, estado: 'esperando_call_center', fkid_notificacion: 9, update: async (data) => Object.assign(jornada, data) };
  const opened = await leerSolicitud({
    jornada,
    notificacion: { id: 9, leida: true, datos: { tipo: 'check_in', estado_solicitud: 'abierta', jornada_id: 3 } },
  });
  expect(opened.atendida).toBe(true);
  expect(jornada.estado).toBe('validada');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/modules/app-repartidor/service.test.js --no-coverage`
Expected: FAIL, cannot find `./service`

- [ ] **Step 3: Implement `service.js`**

Export these functions. Each loads rows when `deps` is omitted and uses the passed rows in tests.

- `replaceCarga({ jornada, lineas, notificacion, replaceLineas })` usa `applyLoadChange`. Si `cancelarSolicitud`, actualiza la notificación a `leida: true` y `datos.estado_solicitud = 'cancelada'`, pone `fkid_notificacion: null`, guarda líneas y `estado: 'borrador'`.
- `solicitarValidacion({ jornada, crearNotificacion })` crea `Notificacion` con `nombre: 'Validar carga del repartidor'`, `prioridad: 'alta'`, `datos: { tipo: 'check_in', estado_solicitud: 'abierta', repartidor_id, jornada_id }` y pasa la jornada a `esperando_call_center`.
- `leerSolicitud({ jornada, notificacion })` devuelve `{ atendida: notificacion.leida && notificacion.datos.estado_solicitud !== 'cancelada' }`. Si `checkInOpens` y `notificacion.id === jornada.fkid_notificacion`, `jornada.estado = 'validada'`.
- `assertRutaDelRepartidor` busca `RutaPedido` cuya `ruta.fkid_repartidor` sea el del token. Si no, error 403 `Pedido no encontrado en tu ruta`.
- `llegada` exige `canListOrders`, setea `llego_en` y `estado_entrega: 'en_camino'`.
- `validarCodigo` exige `llego_en`. Si `codesMatch` es false, error 422 `Código incorrecto, pide al cliente que lo revise`. Si es true, setea `codigo_validado_en` y devuelve `{ valido: true }` sin el código.
- `ajustarProductos` exige `codigo_validado_en`. Resuelve nombre por `Inventario.nombre`. `validateStock` contra cargas de la jornada y cantidades ya entregadas hoy (`Pedido.estado = entregado` de la ruta). Actualiza o crea `ProductoPedido` (`precio_total = cantidad * precio_unidad`) y recalcula `Pedido.total`.
- `entregar` exige código validado, `validatePayment` y archivo en transferencia/mixto. Crea `CobroEntrega`, pone `RutaPedido.estado_entrega = entregado` y `fecha_entrega_real`, `Pedido.estado = entregado`. `nextPoints` sobre el último `saldo_posterior` (0 si no hay). Crea el movimiento. `evaluateLogros` y `findOrCreate` de cada código nuevo. La respuesta del pedido pasa por `stripPhone` y omite `codigo_entrega`.
- `noEntregar` exige una notificación `llamada_cliente` de ese `pedido_id` con `leida: true` y `estado_solicitud: 'abierta'`. Si no, 403. Setea `fallido` / `no_entregado`. No suma puntos.
- `registrarCaja` exige estado `validada` o `cerrada` y archivo. Guarda efectivo, path `comprobantes/<filename>`, `cerrada_en`, `estado: 'cerrada'`.
- `crearSoporte` crea notificación `prioridad: 'media'` o `alta` si `motivo === 'llamada'`, `datos.tipo` `soporte` o `llamada_cliente`.
- `listarPedidos` y `detallePedido` exigen `canListOrders` (403 `Falta la validación del Call Center`). Include cliente attributes `['id', 'nombre_completo']` solamente. No seleccionar `codigo_entrega`.
- `perfil`, `estadisticas`, `logros` usan `dayKey` con `repartidor.ciudad.timezone`. Estadísticas devuelven `{ hoy, semana, mes, puntos, meta: 8 }`. Logros mezclan `emptyLogros()` con los desbloqueados.

Los includes de lista no agregan `telefono`. Un test de `toPedidoDto` en `service.test.js` afirma que el objeto no tiene `telefono` ni `codigo_entrega`.

- [ ] **Step 4: Run the service tests**

Run: `npx jest src/modules/app-repartidor/service.test.js --no-coverage`
Expected: PASS

- [ ] **Step 5: Wire HTTP**

`controller.js` lee `req.repartidorId`, arma la fecha con `dayKey(new Date(), req.repartidor.ciudad?.timezone)`, llama al servicio y responde `res.status(err.status || 500).json({ success: false, message })` o `{ success: true, data }`.

`routes.js`:

```js
const express = require('express');
const router = express.Router();
const { authenticateRepartidor } = require('../../middleware/repartidorAuth');
const { uploadComprobantes } = require('../../utils/uploadImages');
const controller = require('./controller');

router.use(authenticateRepartidor);
router.get('/me', controller.me);
router.get('/jornada', controller.jornada);
router.put('/jornada/carga', controller.replaceCarga);
router.post('/jornada/solicitar-validacion', controller.solicitarValidacion);
router.get('/solicitudes/:notificacionId', controller.leerSolicitud);
router.get('/pedidos', controller.pedidos);
router.get('/pedidos/:id', controller.pedido);
router.post('/pedidos/:id/llegada', controller.llegada);
router.post('/pedidos/:id/solicitar-llamada', controller.solicitarLlamada);
router.post('/pedidos/:id/no-entregado', controller.noEntregar);
router.post('/pedidos/:id/codigo', controller.codigo);
router.put('/pedidos/:id/productos', controller.productos);
router.post('/pedidos/:id/entregar', uploadComprobantes.single('comprobante'), controller.entregar);
router.post('/caja', uploadComprobantes.single('comprobante'), controller.caja);
router.post('/soporte', controller.soporte);
router.get('/estadisticas', controller.estadisticas);
router.get('/logros', controller.logros);

module.exports = router;
```

In `src/app.js` `getAllowedCorsOriginsSet`, add `'capacitor://localhost'` and `'http://localhost'`. After the repartidores mount:

```js
const appRepartidorRoutes = require('./modules/app-repartidor/routes');
app.use('/api/app-repartidor', appRepartidorRoutes);
```

- [ ] **Step 6: Commit**

```bash
git add src/modules/app-repartidor src/app.js
git commit -m "Expose the driver app API."
```

---

### Task 5: Verificación manual del contrato

- [ ] **Step 1: Migrar si la base local no tiene las tablas**

Run: `npx sequelize-cli db:migrate`

- [ ] **Step 2: Confirmar que el módulo carga**

Run: `node -e "require('./src/modules/app-repartidor/routes'); require('./src/app')"`
Expected: el proceso arranca o falla solo por el puerto en uso, no por un módulo faltante. Si `app.js` llama `listen`, preferir `node -e "require('./src/modules/app-repartidor/domain'); require('./src/modules/app-repartidor/routes'); console.log('ok')"`.
Expected: imprime `ok`.

- [ ] **Step 3: Correr Jest del módulo**

Run: `npx jest src/modules/app-repartidor --no-coverage`
Expected: PASS
