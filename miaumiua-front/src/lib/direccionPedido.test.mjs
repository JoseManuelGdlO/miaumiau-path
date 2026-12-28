import assert from "node:assert/strict";
import test from "node:test";
import { faltaDireccion } from "./direccionPedido.ts";

const completa = { calle: "Toma de Zacatecas", numero: "206", colonia: "Benigno Montoya", referencias: "" };

test("faltaDireccion pide calle, número, colonia y CP", () => {
  assert.equal(faltaDireccion({ ...completa, calle: "" }, "34195"), "Escribe la calle.");
  assert.equal(faltaDireccion({ ...completa, numero: "" }, "34195"), "Escribe el número.");
  assert.equal(faltaDireccion({ ...completa, colonia: "" }, "34195"), "Escribe la colonia o el fraccionamiento.");
  assert.equal(faltaDireccion(completa, "3419"), "Agrega el código postal de 5 dígitos para ubicar la casa.");
  assert.equal(faltaDireccion(completa, "34195"), "");
});
