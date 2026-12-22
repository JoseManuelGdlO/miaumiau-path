const FRASES = {
  400: 'Los datos enviados no son válidos.',
  401: 'La sesión venció o no tienes acceso. Vuelve a entrar.',
  403: 'No tienes permiso para hacer esto.',
  404: 'No se encontró lo que se estaba buscando.',
  409: 'Esa acción no se puede hacer con el estado actual.',
  422: 'Faltan datos o algún dato no es válido.',
  500: 'El servidor tuvo un fallo interno.',
  502: 'El servidor no está disponible en este momento.',
  503: 'El servidor no está disponible en este momento.',
  504: 'El servidor tardó demasiado en contestar.',
};

function tecnico(text) {
  return /^(failed to fetch|networkerror.*|load failed|fetch failed|internal server error|bad request|unauthorized|forbidden|not found|error|no se pudo completar la solicitud)$/i.test(text);
}

export function explicarTexto(raw, status) {
  const text = String(raw || '').trim();
  if (/failed to fetch|networkerror|load failed|fetch failed|error de conexión/i.test(text)) {
    return {
      motivo: 'No se pudo conectar con el servidor. Revisa que la app tenga internet y que el sistema esté encendido.',
      codigo: 'RED',
    };
  }
  const http = status || undefined;
  if (tecnico(text)) {
    return {
      motivo: (http && FRASES[http]) || 'No se pudo completar la acción.',
      codigo: http ? String(http) : 'AVISO',
    };
  }
  return {
    motivo: text || 'No se pudo completar la acción.',
    codigo: http ? String(http) : 'AVISO',
  };
}

export function vistaDeError(description, status) {
  const match = String(description || '').match(/^(.*)\nCódigo:\s*(\S+)\s*$/s);
  if (match) {
    const previo = match[2];
    const http = /^\d{3}$/.test(previo) ? Number(previo) : status;
    const explicado = explicarTexto(match[1].trim(), http);
    const codigo = explicado.codigo === 'AVISO' && previo !== 'AVISO' ? previo : explicado.codigo;
    return `${explicado.motivo}\nCódigo: ${codigo}`;
  }
  const explicado = explicarTexto(description, status);
  return `${explicado.motivo}\nCódigo: ${explicado.codigo}`;
}

export function parseApiError(status, body) {
  const message = body && body.message ? body.message : 'No se pudo completar la solicitud';
  const error = new Error(vistaDeError(message, status));
  error.status = status;
  return error;
}

export function authHeader(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}
