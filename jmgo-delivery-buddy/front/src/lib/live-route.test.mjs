import assert from 'node:assert/strict';
import test from 'node:test';
import {
  afterSolicitudRead,
  avisoPushReaction,
  checkInReaction,
  checkInScreen,
  detailReaction,
  routeAfterLogin,
  liveRouteEnabled,
  liveSocketUrl,
  mustReadSolicitud,
  nextRetryMs,
  ordersReaction,
  parseLiveEvent,
  shouldLeaveDelivery,
  siguienteAvisoPush,
} from './live-route.mjs';

test('la url cambia el esquema y conserva el host', () => {
  assert.equal(
    liveSocketUrl('http://localhost:3000/'),
    'ws://localhost:3000/api/app-repartidor/ws',
  );
  assert.equal(
    liveSocketUrl('https://api.miaumiau.com'),
    'wss://api.miaumiau.com/api/app-repartidor/ws',
  );
});

test('el reintento crece hasta 15 segundos', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(nextRetryMs), [1000, 2000, 4000, 8000, 15000, 15000]);
});

test('solo acepta los avisos conocidos', () => {
  assert.deepEqual(parseLiveEvent('{"type":"jornada.actualizada"}'), { type: 'jornada.actualizada' });
  assert.deepEqual(parseLiveEvent('{"type":"ruta.actualizada","pedidoId":4}'), {
    type: 'ruta.actualizada',
    pedidoId: 4,
  });
  assert.deepEqual(parseLiveEvent('{"type":"ruta.actualizada","pedidoId":4,"motivo":"pago"}'), {
    type: 'ruta.actualizada',
    pedidoId: 4,
    motivo: 'pago',
  });
  assert.equal(parseLiveEvent('{"type":"ruta.actualizada","pedidoId":"4"}'), null);
  assert.equal(parseLiveEvent('no-json'), null);
  assert.equal(parseLiveEvent('{"type":"otro"}'), null);
});

test('el socket solo se enciende en check-in y ruta', () => {
  assert.equal(liveRouteEnabled('/check-in'), true);
  assert.equal(liveRouteEnabled('/orders'), true);
  assert.equal(liveRouteEnabled('/orders/'), true);
  assert.equal(liveRouteEnabled('/orders/15'), true);
  assert.equal(liveRouteEnabled('/profile'), false);
  assert.deepEqual(parseLiveEvent('{"type":"soporte.mensaje","texto":"El NIP es 123456"}'), {
    type: 'soporte.mensaje',
    texto: 'El NIP es 123456',
  });
  assert.equal(liveRouteEnabled('/checkout'), true);
});

test('cada pantalla reacciona solo a su aviso', () => {
  assert.equal(checkInReaction('jornada.actualizada'), 'reload-jornada');
  assert.equal(checkInReaction('ready'), 'reload-jornada');
  assert.equal(checkInReaction('solicitud.atendida'), 'open-solicitud');
  assert.equal(checkInReaction('ruta.actualizada'), 'reload-jornada');
  assert.equal(ordersReaction('ruta.actualizada'), 'reload-pedidos');
  assert.equal(ordersReaction('ready'), 'reload-pedidos');
  assert.equal(ordersReaction('jornada.actualizada'), 'reload-pedidos');
  assert.equal(detailReaction({ type: 'ruta.actualizada', pedidoId: 4 }, '4'), 'reload');
  assert.equal(detailReaction({ type: 'ruta.actualizada', pedidoId: 9 }, '4'), 'ignore');
  assert.equal(detailReaction({ type: 'ready' }, '4'), 'reload');
});

test('el aviso de call center no abre la ruta si la jornada sigue en espera', () => {
  assert.equal(
    afterSolicitudRead({ atendida: true, reenvio: false, estado: 'esperando_call_center' }),
    'validating',
  );
  assert.equal(
    afterSolicitudRead({ atendida: true, reenvio: false, estado: 'validada' }),
    'validated',
  );
  assert.equal(
    afterSolicitudRead({ atendida: true, reenvio: false, estado: 'cerrada' }),
    'validated',
  );
  assert.equal(
    afterSolicitudRead({ atendida: false, reenvio: true, estado: 'esperando_call_center' }),
    'idle',
  );
  assert.equal(
    afterSolicitudRead({ atendida: false, reenvio: false, estado: 'borrador' }),
    'idle',
  );
});

test('una jornada en espera se confirma leyendo la solicitud', () => {
  assert.equal(mustReadSolicitud('esperando_call_center'), true);
  assert.equal(mustReadSolicitud('validada'), false);
  assert.equal(mustReadSolicitud('cerrada'), false);
  assert.equal(mustReadSolicitud('borrador'), false);
  assert.equal(mustReadSolicitud(undefined), false);
});

test('una carga ya validada entra a pedidos; el resto pide check-in', () => {
  assert.equal(routeAfterLogin('validada'), '/orders');
  assert.equal(routeAfterLogin('cerrada'), '/orders');
  assert.equal(routeAfterLogin('borrador'), '/check-in');
  assert.equal(routeAfterLogin('esperando_call_center'), '/check-in');
  assert.equal(routeAfterLogin(undefined), '/check-in');
});

test('la pantalla solo queda validada cuando la jornada ya lo está', () => {
  assert.equal(checkInScreen('validada'), 'validated');
  assert.equal(checkInScreen('cerrada'), 'validated');
  assert.equal(checkInScreen('esperando_call_center'), 'validating');
  assert.equal(checkInScreen('borrador'), 'idle');
  assert.equal(checkInScreen(undefined), 'idle');
});

test('el push solo sale en avisos de Call Center, no en ready', () => {
  assert.equal(avisoPushReaction('ruta.actualizada'), 'notify');
  assert.equal(avisoPushReaction('jornada.actualizada'), 'notify');
  assert.equal(avisoPushReaction('solicitud.atendida'), 'notify');
  assert.equal(avisoPushReaction('soporte.mensaje'), 'notify');
  assert.equal(avisoPushReaction('ready'), 'ignore');
  assert.equal(avisoPushReaction('pong'), 'ignore');
});

test('el push usa el aviso nuevo o la asignación, y no se repite', () => {
  const aviso = { id: 8, titulo: 'Pago por transferencia', mensaje: 'Call Center registró el pago', pedido: { id: 4 } };
  assert.deepEqual(
    siguienteAvisoPush({ type: 'ruta.actualizada', pedidoId: 4 }, [aviso], new Set(), new Set()),
    { kind: 'aviso', id: 8, pedidoId: 4, titulo: 'Pago por transferencia', mensaje: 'Call Center registró el pago' },
  );
  assert.deepEqual(
    siguienteAvisoPush({ type: 'ruta.actualizada', pedidoId: 9 }, [], new Set(), new Set()),
    { kind: 'asignacion', pedidoId: 9, titulo: 'Te asignaron un pedido', mensaje: 'Revisa tu ruta.' },
  );
  assert.equal(
    siguienteAvisoPush({ type: 'ruta.actualizada', pedidoId: 9 }, [], new Set(), new Set([9])),
    null,
  );
  assert.equal(
    siguienteAvisoPush({ type: 'ruta.actualizada', pedidoId: 4, motivo: 'pago' }, [], new Set(), new Set()),
    null,
  );
  assert.deepEqual(
    siguienteAvisoPush({ type: 'soporte.mensaje', texto: 'El NIP es 123456' }, [], new Set(), new Set()),
    { kind: 'soporte', titulo: 'Call Center', mensaje: 'El NIP es 123456' },
  );
  assert.equal(siguienteAvisoPush({ type: 'ready' }, [aviso], new Set([8]), new Set()), null);
});

test('se sale de la entrega si el estado releído ya no está abierto', () => {
  assert.equal(shouldLeaveDelivery('fallido'), true);
  assert.equal(shouldLeaveDelivery('cancelado'), true);
  assert.equal(shouldLeaveDelivery('entregado'), true);
  assert.equal(shouldLeaveDelivery('en_camino'), false);
  assert.equal(shouldLeaveDelivery('pendiente'), false);
});
