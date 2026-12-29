import assert from "node:assert/strict";
import test from "node:test";
import { catalogStatusText, catalogSyncLabel } from "./catalog-sync.mjs";

test("una ciudad conectada sin catálogo queda pendiente", () => {
  assert.equal(catalogStatusText({ connected: true }), "Catálogo pendiente");
  assert.equal(catalogStatusText({ connected: true, catalogId: "cat-6" }), "Catálogo conectado");
  assert.equal(catalogStatusText({ connected: false }), null);
});

test("el resultado de la sincronización se lee en español", () => {
  assert.equal(catalogSyncLabel("connected"), "Catálogo conectado");
  assert.equal(catalogSyncLabel("skipped"), "Sin número");
  assert.equal(catalogSyncLabel("error"), "No se pudo conectar");
});
