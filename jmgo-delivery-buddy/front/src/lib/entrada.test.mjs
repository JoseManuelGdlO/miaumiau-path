import assert from "node:assert/strict";
import test from "node:test";
import { entradaRepartidor } from "./entrada.mjs";

test("sin token la primera pantalla es el login", () => {
  assert.equal(entradaRepartidor({ token: false, visto: false, path: "/" }), "/login");
  assert.equal(entradaRepartidor({ token: false, visto: false, path: "/orders" }), "/login");
  assert.equal(entradaRepartidor({ token: false, visto: false, path: "/login" }), null);
});

test("con token, una apertura nueva muestra la bienvenida", () => {
  assert.equal(entradaRepartidor({ token: true, visto: false, path: "/orders" }), "/");
  assert.equal(entradaRepartidor({ token: true, visto: false, path: "/login" }), "/");
  assert.equal(entradaRepartidor({ token: true, visto: false, path: "/" }), null);
});

test("dentro de la misma sesión no saca al repartidor de la ruta", () => {
  assert.equal(entradaRepartidor({ token: true, visto: true, path: "/orders" }), null);
  assert.equal(entradaRepartidor({ token: true, visto: true, path: "/checkout" }), null);
  assert.equal(entradaRepartidor({ token: true, visto: true, path: "/login" }), "/");
});
