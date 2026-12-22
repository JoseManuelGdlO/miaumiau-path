const KNOWN = new Set(['ready', 'pong', 'jornada.actualizada', 'solicitud.atendida', 'ruta.actualizada', 'soporte.mensaje']);

export function liveSocketUrl(apiBaseUrl) {
  const base = String(apiBaseUrl || '').replace(/\/$/, '');
  const wsBase = base.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
  return `${wsBase}/api/app-repartidor/ws`;
}

export function nextRetryMs(attempt) {
  const n = Math.max(0, Number(attempt) || 0);
  return Math.min(15000, 1000 * 2 ** n);
}

export function parseLiveEvent(raw) {
  let message;
  try {
    message = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (!message || !KNOWN.has(message.type)) return null;
  if (message.type === 'ruta.actualizada') {
    if (typeof message.pedidoId !== 'number' || !Number.isFinite(message.pedidoId)) return null;
    const event = { type: message.type, pedidoId: message.pedidoId };
    if (message.motivo === 'pago') event.motivo = 'pago';
    return event;
  }
  if (message.type === 'soporte.mensaje' && typeof message.texto === 'string') {
    return { type: message.type, texto: message.texto };
  }
  return { type: message.type };
}

export function liveRouteEnabled(pathname) {
  return pathname === '/check-in' || pathname === '/checkout' || pathname === '/orders' || pathname.startsWith('/orders/');
}

export function checkInReaction(type) {
  if (type === 'jornada.actualizada' || type === 'ready') return 'reload-jornada';
  if (type === 'ruta.actualizada') return 'reload-jornada';
  if (type === 'solicitud.atendida') return 'open-solicitud';
  return 'ignore';
}

export function mustReadSolicitud(estado) {
  return estado === 'esperando_call_center';
}

export function checkInScreen(estado) {
  if (estado === 'validada' || estado === 'cerrada') return 'validated';
  if (estado === 'esperando_call_center') return 'validating';
  return 'idle';
}

// Un check-in por jornada del día. Si Call Center ya validó (o el día se cerró),
// la sesión entra a pedidos. Borrador, espera o jornada nueva vuelven a check-in.
export function routeAfterLogin(estado) {
  if (estado === 'validada' || estado === 'cerrada') return '/orders';
  return '/check-in';
}

// El socket solo avisa que Call Center leyó el ticket. La jornada pasa a
// validada cuando la app lee GET /solicitudes/:id. Hasta ese estado, la ruta no abre.
export function afterSolicitudRead({ atendida, reenvio, estado }) {
  if (reenvio || estado === 'borrador') return 'idle';
  if (estado === 'validada' || estado === 'cerrada') return 'validated';
  if (atendida || estado === 'esperando_call_center') return 'validating';
  return 'idle';
}

export function ordersReaction(type) {
  if (type === 'ruta.actualizada' || type === 'jornada.actualizada' || type === 'ready') return 'reload-pedidos';
  return 'ignore';
}

export function detailReaction(event, orderId) {
  if (!event) return 'ignore';
  if (event.type === 'ready') return 'reload';
  if (event.type !== 'ruta.actualizada') return 'ignore';
  if (String(event.pedidoId) !== String(orderId)) return 'ignore';
  return 'reload';
}

export function shouldLeaveDelivery(estadoEntrega) {
  return estadoEntrega === 'fallido' || estadoEntrega === 'cancelado' || estadoEntrega === 'no_entregado' || estadoEntrega === 'entregado';
}

export function avisoPushReaction(type) {
  if (type === 'ruta.actualizada' || type === 'jornada.actualizada' || type === 'solicitud.atendida' || type === 'soporte.mensaje') return 'notify';
  return 'ignore';
}

export function siguienteAvisoPush(event, avisos, vistosIds, vistosPedidos) {
  const rows = Array.isArray(avisos) ? avisos : [];
  const nuevo = rows.find((row) => row && row.id != null && !vistosIds.has(row.id) && !vistosIds.has(Number(row.id)));
  if (nuevo) {
    return {
      kind: 'aviso',
      id: nuevo.id,
      pedidoId: nuevo.pedido?.id,
      titulo: String(nuevo.titulo || 'Aviso de Call Center'),
      mensaje: String(nuevo.mensaje || ''),
    };
  }
  if (event?.type === 'ruta.actualizada' && event.motivo !== 'pago' && event.pedidoId != null && !vistosPedidos.has(event.pedidoId)) {
    return {
      kind: 'asignacion',
      pedidoId: event.pedidoId,
      titulo: 'Te asignaron un pedido',
      mensaje: 'Revisa tu ruta.',
    };
  }
  if (event?.type === 'soporte.mensaje' && event.texto) {
    return {
      kind: 'soporte',
      titulo: 'Call Center',
      mensaje: String(event.texto),
    };
  }
  return null;
}
