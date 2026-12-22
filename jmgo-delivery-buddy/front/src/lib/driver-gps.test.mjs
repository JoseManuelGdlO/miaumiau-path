import assert from "node:assert/strict";
import test from "node:test";
import {
  permisoUbicacionDenegado,
  permisoUbicacionOtorgado,
  puedeIniciarWatch,
  postGpsOk,
  reaccionErrorGps,
} from "./gps-watch.mjs";

test("sin permiso granted no se pide el watcher", () => {
  assert.equal(permisoUbicacionOtorgado({ location: "prompt", coarseLocation: "prompt" }), false);
  assert.equal(permisoUbicacionDenegado({ location: "denied", coarseLocation: "denied" }), true);
  assert.equal(permisoUbicacionOtorgado({ location: "granted", coarseLocation: "denied" }), true);
  assert.equal(
    puedeIniciarWatch({ denied: true, watchId: null, starting: false, token: "t" }),
    false,
  );
  assert.equal(
    puedeIniciarWatch({ denied: false, watchId: null, starting: false, token: "t" }),
    true,
  );
});

test("un POST de GPS que no es 2xx se trata como error", () => {
  assert.equal(postGpsOk(200), true);
  assert.equal(postGpsOk(201), true);
  assert.equal(postGpsOk(401), false);
  assert.equal(postGpsOk(500), false);
  assert.equal(postGpsOk(undefined), false);
});

test("un error del watcher suelta watchId y NOT_AUTHORIZED bloquea reintentos", () => {
  assert.deepEqual(reaccionErrorGps({ code: "NOT_AUTHORIZED" }), { denied: true, soltarWatch: true });
  assert.deepEqual(reaccionErrorGps({ code: "POSITION_UNAVAILABLE" }), { denied: false, soltarWatch: true });
  assert.deepEqual(reaccionErrorGps(undefined), { denied: false, soltarWatch: false });
});
