# App repartidor — front

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** El front de `jmgo-delivery-buddy/front` deja el estado en memoria y usa `/api/app-repartidor`.

**Architecture:** `src/lib/api.ts` guarda el token y lanza en 401. Las pantallas actuales llaman a ese cliente. La espera al Call Center consulta cada 3 segundos. La foto usa Capacitor en el teléfono y un input de archivo en el navegador.

**Tech Stack:** React, TanStack Router, Vite, `@capacitor/camera`, `@capacitor/core`.

## Global Constraints

- Base URL: `import.meta.env.VITE_API_BASE_URL`. En el teléfono no es `localhost` de la PC.
- El teléfono del cliente y el código de entrega no se muestran. El demo `482193` se quita.
- Consulta de solicitud: cada 3 segundos. Un fallo de red no da la solicitud por atendida.
- 401 vuelve a `/login` y borra el token.
- 409 en la carga muestra el mensaje y deja el check-in en borrador para volver a solicitar validación.
- Transferencia y mixto no confirman la entrega sin foto. Efectivo sí puede.
- Perfil enlaza `/profile/stats` y `/profile/achievements`.
- Repo de trabajo: `jmgo-delivery-buddy`. Rutas de archivo bajo `front/`.

El backend de `2026-10-06-app-repartidor-backend.md` tiene que estar migrado y corriendo antes de probar estas pantallas.

---

### Task 1: Cliente HTTP

**Files:**
- Create: `front/src/lib/api.ts`
- Create: `front/src/lib/api.test.ts`
- Create: `front/.env.example`

**Interfaces:**
- Consumes: `POST /api/repartidores/login`, el resto bajo `/api/app-repartidor`
- Produces: `login`, `apiFetch`, `getToken`, `clearToken`. `ApiError` con `status` y `message`.

- [ ] **Step 1: Write the failing test**

`front` no tiene runner de unit tests. Agregar en `front/package.json` el script `"test": "node --experimental-strip-types --test src/lib/api.test.ts"` si la versión de Node lo permite. Si `node --test` no carga TypeScript, el archivo de prueba es `front/src/lib/api.test.mjs` y el cliente exporta la función pura en `front/src/lib/api-error.mjs`, importada por `api.ts`.

`front/src/lib/api-error.mjs`:

```js
export function parseApiError(status, body) {
  const message = body && body.message ? body.message : 'No se pudo completar la solicitud';
  const error = new Error(message);
  error.status = status;
  return error;
}

export function authHeader(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}
```

`front/src/lib/api-error.test.mjs`:

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseApiError, authHeader } from './api-error.mjs';

test('401 conserva el mensaje del backend', () => {
  const error = parseApiError(401, { message: 'Token expirado' });
  assert.equal(error.status, 401);
  assert.equal(error.message, 'Token expirado');
});

test('el header solo sale si hay token', () => {
  assert.deepEqual(authHeader(''), {});
  assert.deepEqual(authHeader('abc'), { Authorization: 'Bearer abc' });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run from `front`: `node --test src/lib/api-error.test.mjs`
Expected: FAIL, cannot find module

- [ ] **Step 3: Add the files above and `front/src/lib/api.ts`**

```ts
import { authHeader, parseApiError } from "./api-error.mjs";

const TOKEN_KEY = "mm-repartidor-token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const auth = authHeader(getToken());
  if (auth.Authorization) headers.set("Authorization", auth.Authorization);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}${path}`, { ...init, headers });
  const body = await response.json().catch(() => ({}));
  if (response.status === 401) {
    clearToken();
    if (location.pathname !== "/login") location.assign("/login");
  }
  if (!response.ok) throw parseApiError(response.status, body);
  return body.data;
}

export async function login(email: string, contrasena: string) {
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/api/repartidores/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, contrasena }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw parseApiError(response.status, body);
  const token = body.data.token;
  localStorage.setItem(TOKEN_KEY, token);
  return body.data;
}
```

El login existente responde `{ data: { token, refreshToken, repartidor } }`. Guardar `data.token`.

`front/.env.example`:

```
VITE_API_BASE_URL=http://localhost:3000
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/lib/api-error.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add front/src/lib/api.ts front/src/lib/api-error.mjs front/src/lib/api-error.test.mjs front/.env.example front/package.json
git commit -m "Add the driver API client."
```

---

### Task 2: Login, check-in y espera

**Files:**
- Modify: `front/src/routes/login.tsx`
- Modify: `front/src/routes/check-in.tsx`
- Create: `front/src/lib/poll.ts`

**Interfaces:**
- Consumes: `login`, `apiFetch`
- Produces: `pollSolicitud(id, onTick)` que llama `GET /api/app-repartidor/solicitudes/:id` cada 3000 ms hasta `atendida === true`

- [ ] **Step 1: Add `front/src/lib/poll.ts`**

```ts
import { apiFetch } from "./api";

export function pollSolicitud(id: number, onDone: () => void, onError: (error: Error) => void) {
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    try {
      const data = await apiFetch(`/api/app-repartidor/solicitudes/${id}`);
      if (data.atendida) {
        stopped = true;
        onDone();
        return;
      }
    } catch (error) {
      onError(error as Error);
    }
    if (!stopped) window.setTimeout(tick, 3000);
  };
  void tick();
  return () => {
    stopped = true;
  };
}
```

- [ ] **Step 2: Login real**

En `login.tsx`, el `onSubmit` deja de navegar directo. Lee usuario y contraseña controlados, llama `login(usuario, contrasena)` y solo entonces `navigate({ to: "/check-in" })`. Si `ApiError`, `toast.error(error.message)`. Quitar los `defaultValue` de demo.

- [ ] **Step 3: Check-in real**

`check-in.tsx` al montar hace `GET /api/app-repartidor/jornada`. Si no hay jornada, las líneas empiezan vacías y el repartidor las captura. `PUT /api/app-repartidor/jornada/carga` guarda `{ lineas }`. Si la respuesta es 409, toast con el mensaje y el estado visual vuelve a `idle`.

`sendValidation` llama `POST /api/app-repartidor/jornada/solicitar-validacion` y `pollSolicitud`. Al terminar, `navigate({ to: "/orders" })`. Quitar el `setTimeout` de 1400 ms. Quitar imports de `@/data/mock`.

- [ ] **Step 4: Commit**

```bash
git add front/src/lib/poll.ts front/src/routes/login.tsx front/src/routes/check-in.tsx
git commit -m "Connect login and check-in to the driver API."
```

---

### Task 3: Pedidos, entrega, caja y soporte

**Files:**
- Create: `front/src/lib/camera.ts`
- Modify: `front/package.json` (dependencias `@capacitor/core` y `@capacitor/camera`)
- Modify: `front/src/routes/orders.index.tsx`
- Modify: `front/src/routes/orders.$id.tsx`
- Modify: `front/src/routes/checkout.tsx`
- Modify: `front/src/routes/support.tsx`
- Modify: `front/src/context/app-state.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `pollSolicitud`
- Produces: `takeReceiptPhoto(): Promise<File>` 

- [ ] **Step 1: Camera helper**

```ts
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

export async function takeReceiptPhoto(): Promise<File> {
  if (Capacitor.isNativePlatform()) {
    const photo = await Camera.getPhoto({
      quality: 70,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Camera,
    });
    const blob = await (await fetch(photo.dataUrl!)).blob();
    return new File([blob], "comprobante.jpg", { type: blob.type || "image/jpeg" });
  }
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.capture = "environment";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) reject(new Error("No se eligió foto"));
      else resolve(file);
    };
    input.click();
  });
}
```

Run from `front`: `npm install @capacitor/core @capacitor/camera`

- [ ] **Step 2: Lista y detalle**

`orders.index.tsx` carga `GET /api/app-repartidor/pedidos`. Si es 403, mostrar el mensaje y un enlace a `/check-in`. No leer `routeOrders`.

`orders.$id.tsx`:

- Llegada: `POST /pedidos/:id/llegada`.
- Cliente no está: `POST /pedidos/:id/solicitar-llamada`, esperar el poll, y solo entonces habilitar `POST /pedidos/:id/no-entregado`.
- Código: `POST /pedidos/:id/codigo` con `{ codigo }`. Borrar el párrafo `Demo: el código es`.
- Productos: `PUT /pedidos/:id/productos`.
- Entregar: `FormData` con `metodo`, `monto_efectivo`, `monto_transferencia` y, si no es efectivo, `comprobante` desde `takeReceiptPhoto()`. `POST /pedidos/:id/entregar`.
- Quitar `CALL_CENTER_PHONE` del mock. El botón de llamar al Call Center sigue como enlace `tel:` solo si el perfil de la ciudad trae un número en `GET /me`; si no viene, ese botón no se renderiza.

`app-state.tsx` deja de sembrar `truckLoad` y `routeOrders`. Conserva solo lo que una pantalla todavía lee en memoria durante la navegación de un mismo pedido (paso actual). Los totales de perfil salen de `GET /me`.

- [ ] **Step 3: Caja y soporte**

`checkout.tsx` envía `POST /api/app-repartidor/caja` con `FormData` (`efectivo`, `comprobante`). Sin foto no llama al API.

`support.tsx` cada fila y el botón principal llaman `POST /api/app-repartidor/soporte` con `{ motivo: "llamada" | "incidencia" | "no_localizado" | "otro" }` y hacen poll hasta `atendida`.

- [ ] **Step 4: Commit**

```bash
git add front/src/lib/camera.ts front/src/routes front/src/context/app-state.tsx front/package.json front/package-lock.json
git commit -m "Drive orders, delivery, checkout, and support from the API."
```

El lockfile puede ser `bun.lock` o `package-lock.json`. Agregar el que el install haya modificado.

---

### Task 4: Perfil, estadísticas y logros

**Files:**
- Modify: `front/src/routes/profile.index.tsx`
- Create: `front/src/routes/profile.stats.tsx`
- Create: `front/src/routes/profile.achievements.tsx`

**Interfaces:**
- Consumes: `GET /me`, `GET /estadisticas`, `GET /logros`
- Produces: rutas `/profile/stats` y `/profile/achievements`

- [ ] **Step 1: Perfil**

`profile.index.tsx` carga `GET /api/app-repartidor/me`. Muestra `nombre`, entregas de hoy y efectivo. Cerrar sesión llama `clearToken()` y navega a `/login`. Agregar dos filas que navegan a `/profile/stats` y `/profile/achievements`, con el mismo row que Cerrar sesión.

- [ ] **Step 2: Estadísticas**

`profile.stats.tsx` usa `createFileRoute("/profile/stats")`. Pinta hoy, semana, mes, puntos y una barra `hoy / meta` con `meta` 8 que viene del API. Header con volver a `/profile`.

- [ ] **Step 3: Logros**

`profile.achievements.tsx` usa `createFileRoute("/profile/achievements")`. Lista los cinco códigos. Si `desbloqueado_en` tiene fecha, check. Si es null, candado. Textos:

- `primera_entrega`: Primera entrega. Completa tu primera entrega.
- `ruta_rapida`: Ruta rápida. Completa 5 entregas en un día.
- `cien_puntos`: 100 puntos. Alcanza tus primeros 100 puntos.
- `racha_cinco_dias`: Racha de entregas. Completa entregas durante 5 días consecutivos.
- `heroe_cien_entregas`: Héroe Miau Miau. Completa 100 entregas.

- [ ] **Step 4: Commit**

```bash
git add front/src/routes/profile.index.tsx front/src/routes/profile.stats.tsx front/src/routes/profile.achievements.tsx
git commit -m "Show driver stats and achievements from the API."
```

---

### Task 5: Recorrido en el navegador

- [ ] **Step 1: Copiar el env y levantar**

`cp front/.env.example front/.env` y apuntar `VITE_API_BASE_URL` al backend local.
Run from `front`: `npm run dev`

- [ ] **Step 2: Recorrer**

Login con un repartidor real. Enviar check-in. En otra sesión de oficina, `PATCH /api/notificaciones/:id/marcar-leida`. La app entra a pedidos sin recargar a mano. Abrir un pedido, teclear un código incorrecto y ver el mismo mensaje, sin el código en pantalla. Completar una entrega en efectivo. Abrir estadísticas y logros. Borrar el token en localStorage y confirmar la vuelta a `/login`.
