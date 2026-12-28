# App repartidor — Ionic

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Crear `jmgo-delivery-buddy/mobile` para embeber el build estático del front en Capacitor, en Android e iOS.

**Architecture:** El front se construye en modo SPA. `scripts/sync-web.mjs` copia `front/dist/client` a `mobile/www`. Capacitor no tiene pantallas propias. La cámara nativa la declara este proyecto para que `cap sync` la enlace; el front ya llama a `@capacitor/camera`.

**Tech Stack:** Capacitor 7, `@capacitor/camera`, `@capacitor/status-bar`, Android, iOS.

## Global Constraints

- `appId`: `com.intelekia.miaumiau.repartidores`
- `appName`: `Miau Miau Repartidores`
- `webDir`: `www`
- El sync copia `../front/dist/client` y exige `index.html` ahí.
- `VITE_API_BASE_URL` del build no puede ser `localhost` de la PC cuando se instala en un teléfono.
- CORS del backend ya incluye `capacitor://localhost` y `http://localhost` en el plan de backend.
- Repo de trabajo: `jmgo-delivery-buddy`.

El plan de front tiene que poder hacer `npm run build` antes de esta verificación.

---

### Task 1: Build estático del front

**Files:**
- Modify: `front/vite.config.ts`

**Interfaces:**
- Consumes: `@lovable.dev/vite-tanstack-config`
- Produces: `front/dist/client/index.html` después de `npm run build`

- [ ] **Step 1: Activar SPA**

Reemplazar el contenido de `front/vite.config.ts` por:

```ts
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    spa: {
      enabled: true,
    },
  },
  vite: {
    base: "./",
  },
});
```

El `server.entry` actual se quita porque el WebView no ejecuta el servidor Nitro.

- [ ] **Step 2: Build**

Run from `front`: `npm run build`
Expected: existe `front/dist/client/index.html`. Si el plugin escribe el cliente en otra carpeta, el comando debe fallar en el task 2 hasta que `sync-web.mjs` apunte a la carpeta que sí contiene `index.html`. No dejar el servidor SSR como destino.

- [ ] **Step 3: Commit**

```bash
git add front/vite.config.ts
git commit -m "Build the driver front as a static SPA."
```

---

### Task 2: Proyecto Capacitor

**Files:**
- Create: `mobile/package.json`
- Create: `mobile/capacitor.config.ts`
- Create: `mobile/scripts/sync-web.mjs`
- Create: `mobile/README.md`
- Create: `mobile/.gitignore`

**Interfaces:**
- Consumes: `front/dist/client`
- Produces: `npm run sync:android` y `npm run sync:ios` en `mobile`

- [ ] **Step 1: Escribir los archivos**

`mobile/package.json`:

```json
{
  "name": "mobile",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build:web": "npm --prefix ../front run build",
    "copy:web": "node ./scripts/sync-web.mjs",
    "sync:android": "npm run build:web && npm run copy:web && npx cap sync android",
    "sync:ios": "npm run build:web && npm run copy:web && npx cap sync ios",
    "add:android": "npx cap add android",
    "add:ios": "npx cap add ios",
    "android": "npm run sync:android && npx cap open android",
    "ios": "npm run sync:ios && npx cap open ios"
  },
  "license": "MIT",
  "description": "Ionic Capacitor wrapper for the Miau Miau driver front",
  "dependencies": {
    "@capacitor/android": "^7.6.2",
    "@capacitor/camera": "^7.0.2",
    "@capacitor/cli": "^7.6.2",
    "@capacitor/core": "^7.6.2",
    "@capacitor/ios": "^7.6.2",
    "@capacitor/status-bar": "^7.0.2"
  }
}
```

`mobile/capacitor.config.ts`:

```ts
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.intelekia.miaumiau.repartidores",
  appName: "Miau Miau Repartidores",
  webDir: "www",
  plugins: {
    StatusBar: {
      overlaysWebView: false,
    },
  },
  server: {
    androidScheme: "http",
  },
};

export default config;
```

`mobile/scripts/sync-web.mjs`:

```js
import { cp, mkdir, rm, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frontendDist = path.resolve(mobileRoot, "..", "front", "dist", "client");
const mobileWww = path.resolve(mobileRoot, "www");

async function syncWebAssets() {
  await access(path.join(frontendDist, "index.html"));
  await rm(mobileWww, { recursive: true, force: true });
  await mkdir(mobileWww, { recursive: true });
  await cp(frontendDist, mobileWww, { recursive: true });
  console.log("front/dist/client sincronizado en mobile/www");
}

syncWebAssets().catch((error) => {
  console.error(error.message || "No existe front/dist/client/index.html. Ejecuta npm run build en front.");
  process.exit(1);
});
```

`mobile/.gitignore`:

```
node_modules
www
android/.gradle
android/app/build
android/build
ios/App/Pods
ios/DerivedData
```

`mobile/README.md` explica: la UI vive en `front`. `npm run sync:android` y `npm run sync:ios` construyen, copian y sincronizan. `VITE_API_BASE_URL` tiene que ser una IP o un dominio que el teléfono alcance.

- [ ] **Step 2: Instalar y agregar plataformas**

Run from `mobile`:

```bash
npm install
npx cap add android
npx cap add ios
```

Expected: existen `mobile/android` y `mobile/ios`.

- [ ] **Step 3: Permiso de cámara en Android**

En `mobile/android/app/src/main/AndroidManifest.xml`, dentro de `<manifest>`, agregar:

```xml
<uses-permission android:name="android.permission.CAMERA" />
```

En iOS, `mobile/ios/App/App/Info.plist` debe tener `NSCameraUsageDescription` con el texto `La app usa la cámara para el comprobante de pago y el depósito del día.`

- [ ] **Step 4: Sync de prueba**

Run from `mobile`: `npm run copy:web`
Expected: imprime `front/dist/client sincronizado en mobile/www` y existe `mobile/www/index.html`.

- [ ] **Step 5: Commit**

```bash
git add mobile/package.json mobile/package-lock.json mobile/capacitor.config.ts mobile/scripts/sync-web.mjs mobile/README.md mobile/.gitignore mobile/android mobile/ios
git commit -m "Add the Capacitor shell for the driver app."
```

No agregar `mobile/www`, `node_modules` ni carpetas de build.

---

### Task 3: Verificación en el teléfono

- [ ] **Step 1: Build con API alcanzable**

En `front/.env`, `VITE_API_BASE_URL` es la IP LAN del backend o un dominio, no `http://localhost:3000`.
Run from `mobile`: `npm run sync:android`

- [ ] **Step 2: Abrir Android**

Run: `npx cap open android`
Expected: el WebView muestra el splash. Login contra el backend. En transferencia, la cámara del teléfono abre y la foto queda en `miaumiau-backend/uploads/comprobantes`.
