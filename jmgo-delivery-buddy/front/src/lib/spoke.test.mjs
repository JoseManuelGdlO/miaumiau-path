import assert from "node:assert/strict";
import test from "node:test";
import { enlaceSpoke } from "./spoke.mjs";

test("Android abre Spoke con el domicilio de esta parada", () => {
  const href = enlaceSpoke({
    lat: 24.0277,
    lng: -104.6532,
    address: "Melchor Ocampo 234 Durango",
    ua: "Mozilla/5.0 (Linux; Android 14)",
  });
  assert.match(href, /^intent:\/\/24\.0277,-104\.6532\?q=/);
  assert.match(href, /package=com\.underwood\.route_optimiser/);
  assert.match(href, /Melchor%20Ocampo%20234/);
});

test("sin Android usa geo con la dirección", () => {
  const href = enlaceSpoke({
    lat: 24.0277,
    lng: -104.6532,
    address: "Melchor Ocampo 234 Durango",
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)",
  });
  assert.equal(href, "geo:24.0277,-104.6532?q=Melchor%20Ocampo%20234%20Durango");
});

test("sin domicilio ni coords no hay enlace", () => {
  assert.equal(enlaceSpoke({ ua: "Android" }), "");
});
