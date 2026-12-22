export function permisoUbicacionOtorgado(perm) {
  return perm?.location === "granted" || perm?.coarseLocation === "granted";
}

export function permisoUbicacionDenegado(perm) {
  return perm?.location === "denied" && perm?.coarseLocation === "denied";
}

export function puedeIniciarWatch({ denied, watchId, starting, token }) {
  return Boolean(token) && !denied && !watchId && !starting;
}

export function postGpsOk(status) {
  const n = Number(status);
  return n >= 200 && n < 300;
}

export function reaccionErrorGps(error) {
  if (!error) return { denied: false, soltarWatch: false };
  return {
    denied: error.code === "NOT_AUTHORIZED",
    soltarWatch: true,
  };
}
