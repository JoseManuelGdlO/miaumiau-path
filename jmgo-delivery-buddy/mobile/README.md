# Miau Miau Repartidores — Capacitor

La UI vive en `front`. Este directorio es el wrapper nativo (Android / iOS) con Ionic Capacitor.

## Sync

`npm run sync:android` y `npm run sync:ios` construyen el front, copian el resultado a `www` y sincronizan la plataforma.

También puedes copiar un build existente con `npm run copy:web` (usa `front/.output/public`).

## API

`VITE_API_BASE_URL` tiene que ser una IP o un dominio que el teléfono alcance.
