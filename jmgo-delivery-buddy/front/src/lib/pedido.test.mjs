import assert from "node:assert/strict";
import test from "node:test";
import { minutosDelDia, pasoLasCinco, puedeCheckoutLista, visibleEnFranja } from "./pedido.ts";

function at(iso) {
  return new Date(iso);
}

test("minutosDelDia cuenta hora y minuto en America/Mexico_City", () => {
  assert.equal(minutosDelDia(at("2026-11-18T15:30:00-06:00")), 15 * 60 + 30);
  assert.equal(minutosDelDia(at("2026-11-18T00:00:00-06:00")), 0);
  assert.equal(minutosDelDia(at("2026-11-18T09:30:00-06:00")), 9 * 60 + 30);
});

test("visibleEnFranja muestra la franja propia y pasa la mañana abierta a tarde desde las 11:30", () => {
  const mananaAbierta = { franja: "manana", estadoEntrega: "en_ruta" };
  const mananaEntregada = { franja: "manana", estadoEntrega: "entregado" };
  const tardeAbierta = { franja: "tarde", estadoEntrega: "pendiente" };
  const antes = at("2026-11-18T11:29:00-06:00");
  const corte = at("2026-11-18T11:30:00-06:00");

  assert.equal(visibleEnFranja(mananaAbierta, "manana", antes), true);
  assert.equal(visibleEnFranja(tardeAbierta, "tarde", antes), true);
  assert.equal(visibleEnFranja(mananaAbierta, "tarde", antes), false);
  assert.equal(visibleEnFranja(mananaAbierta, "tarde", corte), true);
  assert.equal(visibleEnFranja(mananaEntregada, "tarde", corte), false);
  assert.equal(visibleEnFranja(tardeAbierta, "manana", corte), false);
});

test("puedeCheckoutLista no espera a otra franja", () => {
  const base = { esperandoLiberacion: false, checkoutHecho: false, hayPedidos: true };
  assert.equal(puedeCheckoutLista(base), true);
  assert.equal(puedeCheckoutLista({ ...base, otherOpen: true }), true);
  assert.equal(puedeCheckoutLista({ ...base, esperandoLiberacion: true }), false);
  assert.equal(puedeCheckoutLista({ ...base, checkoutHecho: true }), false);
  assert.equal(puedeCheckoutLista({ ...base, hayPedidos: false }), false);
});

test("pasoLasCinco es true desde las 17:00 en Mexico", () => {
  assert.equal(pasoLasCinco(at("2026-11-18T16:59:00-06:00")), false);
  assert.equal(pasoLasCinco(at("2026-11-18T17:00:00-06:00")), true);
  assert.equal(pasoLasCinco(at("2026-11-18T21:10:00-06:00")), true);
});
