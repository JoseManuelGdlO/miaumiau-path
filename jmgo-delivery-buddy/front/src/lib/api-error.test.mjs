import assert from 'node:assert/strict';
import test from 'node:test';
import { parseApiError, authHeader, vistaDeError } from './api-error.mjs';

test('401 conserva el mensaje del backend', () => {
  const error = parseApiError(401, { message: 'Token expirado' });
  assert.equal(error.status, 401);
  assert.equal(error.message, 'Token expirado\nCódigo: 401');
});

test('sin respuesta del servidor explica la causa y el código', () => {
  assert.equal(
    vistaDeError('Failed to fetch'),
    'No se pudo conectar con el servidor. Revisa que la app tenga internet y que el sistema esté encendido.\nCódigo: RED',
  );
});

test('el header solo sale si hay token', () => {
  assert.deepEqual(authHeader(''), {});
  assert.deepEqual(authHeader('abc'), { Authorization: 'Bearer abc' });
});
