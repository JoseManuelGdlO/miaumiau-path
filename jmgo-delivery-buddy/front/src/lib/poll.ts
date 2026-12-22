import { apiFetch } from "./api";

export function pollSolicitud(
  id: number,
  onDone: () => void,
  onError: (error: Error) => void,
  onReenvio?: () => void,
) {
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    try {
      const data = await apiFetch(`/api/app-repartidor/solicitudes/${id}`) as { atendida?: boolean; reenvio?: boolean };
      // stop() pudo llamarse mientras esperábamos la respuesta: no notificar.
      if (stopped) return;
      if (data.atendida) {
        stopped = true;
        onDone();
        return;
      }
      if (data.reenvio && onReenvio) {
        stopped = true;
        onReenvio();
        return;
      }
    } catch (error) {
      if (stopped) return;
      onError(error as Error);
    }
    if (!stopped) window.setTimeout(tick, 3000);
  };
  void tick();
  return () => {
    stopped = true;
  };
}
