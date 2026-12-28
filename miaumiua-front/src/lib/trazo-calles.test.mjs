import assert from 'node:assert/strict';
import test from 'node:test';
import { esTrazoCalle, unirTrazos } from './trazo-calles.mjs';

test('esTrazoCalle pide mas puntos que las paradas', () => {
  const paradas = [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, { lat: 3, lng: 3 }];
  assert.equal(esTrazoCalle(paradas, paradas.length), false);
  assert.equal(esTrazoCalle([...paradas, { lat: 4, lng: 4 }], paradas.length), true);
  assert.equal(esTrazoCalle([{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }], 2), false);
});

test('unirTrazos pega tramos sin repetir el punto de corte', () => {
  const a = [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }];
  const b = [{ lat: 2, lng: 2 }, { lat: 3, lng: 3 }];
  assert.deepEqual(unirTrazos([a, b]), [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, { lat: 3, lng: 3 }]);
  assert.deepEqual(unirTrazos([a, []]), []);
});
