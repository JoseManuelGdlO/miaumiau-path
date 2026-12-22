import assert from "node:assert/strict";
import test from "node:test";
import { destPedido, destRecordado, geojsonAPath, mismoPunto, pedirRutaCalles, puntoValido, recordarDest, rutaDeCalles, splitRuta } from "./ruta-progreso.mjs";

test("0,0 no es un domicilio", () => {
  assert.equal(puntoValido(0, 0), null);
  assert.deepEqual(puntoValido(24.02, -104.66), { lat: 24.02, lng: -104.66 });
});

test("el GPS del repartidor no cuenta como el punto de entrega", () => {
  const gps = { lat: 24.0277, lng: -104.653 };
  assert.equal(mismoPunto(gps, gps), true);
  assert.equal(destPedido(24.0277, -104.653, gps), null);
  assert.deepEqual(destPedido(24.05, -104.70, gps), { lat: 24.05, lng: -104.70 });
});

test("dos puntos no son una ruta de calles", () => {
  assert.deepEqual(rutaDeCalles([{ lat: 24, lng: -104 }, { lat: 24.1, lng: -104.1 }]), []);
  assert.equal(rutaDeCalles([{ lat: 24, lng: -104 }, { lat: 24.01, lng: -104.01 }, { lat: 24.02, lng: -104.02 }]).length, 3);
});

test("geojson lng,lat se vuelve lat,lng", () => {
  const path = geojsonAPath([[-104.66, 24.02], [-104.65, 24.03], [-104.64, 24.04]]);
  assert.equal(path[0].lat, 24.02);
  assert.equal(path[0].lng, -104.66);
});

test("recordarDest no geocodifica otra vez la misma calle", () => {
  recordarDest("Río de Janeiro 200", { lat: 24.05, lng: -104.70 });
  assert.deepEqual(destRecordado("río de janeiro 200"), { lat: 24.05, lng: -104.70 });
});

test("pedirRutaCalles lee la geometría de OSRM", async () => {
  const path = await pedirRutaCalles(
    { lat: 24.02, lng: -104.66 },
    { lat: 24.04, lng: -104.64 },
    async () => ({ json: async () => ({ routes: [{ geometry: { coordinates: [[-104.66, 24.02], [-104.65, 24.03], [-104.64, 24.04]] } }] }) }),
  );
  assert.equal(path.length, 3);
  let hits = 0;
  const again = await pedirRutaCalles(
    { lat: 24.02, lng: -104.66 },
    { lat: 24.04, lng: -104.64 },
    async () => {
      hits += 1;
      return { json: async () => ({ routes: [] }) };
    },
  );
  assert.equal(hits, 0);
  assert.equal(again.length, 3);
});

test("splitRuta deja atrás lo ya recorrido", () => {
  const path = [
    { lat: 24.00, lng: -104.60 },
    { lat: 24.01, lng: -104.61 },
    { lat: 24.02, lng: -104.62 },
  ];
  const { hecho, falta } = splitRuta(path, { lat: 24.01, lng: -104.61 });
  assert.equal(hecho.length, 2);
  assert.equal(falta[0].lat, 24.01);
  assert.equal(falta.at(-1).lat, 24.02);
});
