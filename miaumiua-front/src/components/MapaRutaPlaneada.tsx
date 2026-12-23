import { useEffect, useRef, useState } from "react";
import { siteSettingsService } from "@/services/siteSettingsService";
import { decodePolyline, esTrazoCalle, loadMaps, mapsApi, mapsKey, pedirTrazoRuta, pin } from "@/lib/googleMaps";

const ROSA = "#E83E8C";
const NARANJA = "#FF6300";
const VERDE = "#16A34A";
const geoMemo = new Map<string, Punto | null>();

type Punto = { lat: number; lng: number };
type Parada = {
  lat?: number | null;
  lng?: number | null;
  orden_entrega?: number | null;
  numero?: string | null;
  direccion?: string | null;
};
type Stop = { parada: Parada; punto: Punto; orden: number };

function textoMinutosRuta(minutos?: number | null) {
  const m = Math.round(Number(minutos) || 0);
  if (m <= 0) return "";
  if (m >= 60) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
  return `${m} min`;
}

function kmEntre(a: Punto, b: Punto) {
  const kmLat = (b.lat - a.lat) * 111;
  const kmLng = (b.lng - a.lng) * 111 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot(kmLat, kmLng);
}

// shortcut: 30 km/h en línea más 5 min por parada; subir cuando el trazo guarde los km de calle
function minutosPorDistancia(puntos: Punto[]) {
  let km = 0;
  for (let i = 1; i < puntos.length; i += 1) km += kmEntre(puntos[i - 1], puntos[i]);
  return Math.round((km / 30) * 60);
}

function puntoDe(parada: Parada): Punto | null {
  const lat = Number(parada.lat);
  const lng = Number(parada.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  if (Math.abs(lat - 24.0277) < 0.0003 && Math.abs(lng + 104.6532) < 0.0003) return null;
  return { lat, lng };
}

function geocodeDireccion(
  maps: NonNullable<ReturnType<typeof mapsApi>>,
  query: string,
  ciudad: string | null,
): Promise<Punto | null> {
  const address = `${query}${ciudad ? `, ${ciudad}` : ""}, México`;
  if (geoMemo.has(address)) return Promise.resolve(geoMemo.get(address) || null);
  if (!maps.Geocoder) return Promise.resolve(null);
  const geocoder = new maps.Geocoder();
  return new Promise((resolve) => {
    geocoder.geocode({ address }, (results, status) => {
      const loc = results?.[0]?.geometry?.location;
      if (status !== "OK" || !loc) {
        geoMemo.set(address, null);
        return resolve(null);
      }
      const punto = puntoDe({ lat: loc.lat(), lng: loc.lng() });
      geoMemo.set(address, punto);
      resolve(punto);
    });
  });
}

type Overlay = { setMap: (m: unknown) => void };
type MapHandle = { fitBounds: (b: unknown) => void };
type LineHandle = Overlay & { setPath?: (p: Punto[]) => void };

export function MapaRutaPlaneada({
  paradas = [],
  polylineEncoded = null,
  ciudad = null,
  bodegaDireccion = null,
  tiempoEstimado = null,
  distanciaEstimada = null,
}: {
  paradas?: Parada[];
  polylineEncoded?: string | null;
  ciudad?: string | null;
  bodegaDireccion?: string | null;
  tiempoEstimado?: number | null;
  distanciaEstimada?: number | null;
}) {
  const key = mapsKey();
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapHandle | null>(null);
  const lineRef = useRef<LineHandle | null>(null);
  const bordeRef = useRef<LineHandle | null>(null);
  const pinsRef = useRef<Overlay[]>([]);
  const sello = useRef("");
  const [apagada, setApagada] = useState(false);
  const [failed, setFailed] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [trazando, setTrazando] = useState(false);
  const [soloRectas, setSoloRectas] = useState(false);
  const [minutosTrazo, setMinutosTrazo] = useState(0);
  const [stops, setStops] = useState<Stop[]>([]);
  const [bodega, setBodega] = useState<Punto | null>(null);
  const clave = paradas.map((parada) => `${parada.orden_entrega}:${parada.lat},${parada.lng}:${parada.direccion || ""}`).join("|");
  const vista = `${bodega ? `${bodega.lat},${bodega.lng}|` : ""}${stops.map((row) => `${row.orden}:${row.punto.lat},${row.punto.lng}`).join("|")}`;

  useEffect(() => {
    void siteSettingsService.getPublic().then((res) => {
      setApagada(Boolean(res.data?.mapsApiApagada));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!paradas.length) {
      setStops([]);
      setBuscando(false);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const ya = paradas
      .map((parada, index) => ({ parada, punto: puntoDe(parada), orden: Number(parada.orden_entrega) || index + 1 }))
      .filter((row): row is Stop => Boolean(row.punto));
    if (ya.length === paradas.length) {
      setStops(ya.sort((a, b) => a.orden - b.orden));
      setBuscando(false);
      return;
    }
    if (!key || apagada) {
      setStops(ya);
      setBuscando(false);
      return;
    }
    void loadMaps(key).then(async () => {
      const maps = mapsApi();
      if (!vivo || !maps) {
        if (vivo) {
          setStops(ya);
          setBuscando(false);
          if (!maps) setFailed(true);
        }
        return;
      }
      const rows: Stop[] = [];
      for (let index = 0; index < paradas.length; index += 1) {
        const parada = paradas[index];
        const orden = Number(parada.orden_entrega) || index + 1;
        let punto = puntoDe(parada);
        if (!punto && parada.direccion) punto = await geocodeDireccion(maps, parada.direccion, ciudad);
        if (punto) rows.push({ parada, punto, orden });
      }
      if (!vivo) return;
      setStops(rows.sort((a, b) => a.orden - b.orden));
      setBuscando(false);
    }).catch(() => {
      if (!vivo) return;
      setStops(ya);
      setBuscando(false);
      setFailed(true);
    });
    return () => {
      vivo = false;
    };
  }, [key, apagada, clave, ciudad]);

  useEffect(() => {
    if (!bodegaDireccion || !key || apagada) {
      setBodega(null);
      return;
    }
    let vivo = true;
    void loadMaps(key).then(async () => {
      const maps = mapsApi();
      if (!vivo || !maps) return;
      const punto = await geocodeDireccion(maps, bodegaDireccion, ciudad);
      if (vivo) setBodega(punto);
    }).catch(() => {
      if (vivo) setBodega(null);
    });
    return () => {
      vivo = false;
    };
  }, [key, apagada, bodegaDireccion, ciudad]);

  useEffect(() => {
    if (!key || apagada || stops.length === 0) return;
    let vivo = true;
    void loadMaps(key).then(async () => {
      const el = node.current;
      const maps = mapsApi();
      if (!vivo || !el) return;
      if (!maps) {
        setFailed(true);
        return;
      }
      if (!mapRef.current || el.childElementCount === 0) {
        mapRef.current = new maps.Map(el, {
          center: stops[0].punto,
          zoom: 13,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: "cooperative",
        });
        lineRef.current = null;
        bordeRef.current = null;
      }
      const map = mapRef.current;
      for (const pinMark of pinsRef.current) pinMark.setMap(null);
      pinsRef.current = stops.map((row) => new maps.Marker({
        map,
        position: row.punto,
        icon: pin(maps, ROSA, String(row.orden)),
        title: `Entrega ${row.orden}`,
        zIndex: row.orden,
      }));
      if (bodega) {
        pinsRef.current.push(new maps.Marker({
          map,
          position: bodega,
          icon: pin(maps, VERDE, "B"),
          title: "Bodega",
          zIndex: 0,
        }));
      }
      if (vista !== sello.current) {
        sello.current = vista;
        const bounds = new maps.LatLngBounds();
        for (const row of stops) bounds.extend(row.punto);
        if (bodega) bounds.extend(bodega);
        map.fitBounds(bounds);
      }
      const puntos = bodega
        ? [bodega, ...stops.map((row) => row.punto), bodega]
        : stops.map((row) => row.punto);
      if (puntos.length < 2) {
        lineRef.current?.setMap(null);
        bordeRef.current?.setMap(null);
        return;
      }
      setTrazando(true);
      let path = decodePolyline(polylineEncoded || "");
      let minutos = 0;
      if (!esTrazoCalle(path, puntos.length)) {
        try {
          const trazo = await pedirTrazoRuta(maps, puntos);
          path = trazo.path;
          minutos = trazo.minutos;
        } catch {
          path = [];
        }
      }
      if (!vivo) return;
      const calles = esTrazoCalle(path, puntos.length);
      if (!calles) path = puntos;
      setSoloRectas(!calles);
      setMinutosTrazo(minutos);
      setTrazando(false);
      if (!bordeRef.current) {
        bordeRef.current = new maps.Polyline({
          map,
          path,
          strokeColor: "#FFFFFF",
          strokeWeight: 8,
          strokeOpacity: 0.95,
          zIndex: 1,
        });
      } else {
        bordeRef.current.setMap(map);
        bordeRef.current.setPath?.(path);
      }
      if (!lineRef.current) {
        lineRef.current = new maps.Polyline({
          map,
          path,
          strokeColor: NARANJA,
          strokeWeight: 5,
          strokeOpacity: 0.95,
          zIndex: 2,
        });
      } else {
        lineRef.current.setMap(map);
        lineRef.current.setPath?.(path);
      }
    }).catch(() => {
      if (vivo) {
        setTrazando(false);
        setFailed(true);
      }
    });
    return () => {
      vivo = false;
    };
  }, [key, apagada, vista, bodega, stops, polylineEncoded]);

  if (!paradas.length) return null;
  if (buscando && stops.length === 0) {
    return (
      <div className="overflow-hidden rounded-lg border bg-card">
        <p className="px-3 py-2 text-xs font-medium text-muted-foreground">Ruta planeada · ubicando {paradas.length} paradas</p>
        <div className="h-80 w-full bg-muted" />
      </div>
    );
  }
  if (stops.length === 0) {
    return (
      <div className="overflow-hidden rounded-lg border bg-card">
        <p className="px-3 py-2 text-xs font-medium text-muted-foreground">Ruta planeada · sin paradas ubicadas</p>
        <div className="mx-3 mb-3 flex h-80 items-end rounded-md bg-muted p-3">
          <p className="text-sm text-foreground">Esas direcciones no se encontraron en el mapa. Comunícate a soporte para confirmarlas.</p>
        </div>
      </div>
    );
  }
  const sinMapa = apagada || !key || failed;
  const puntosTiempo = bodega
    ? [bodega, ...stops.map((row) => row.punto), bodega]
    : stops.map((row) => row.punto);
  const kmGuardados = Number(distanciaEstimada) > 0 ? Math.round((Number(distanciaEstimada) / 30) * 60) : 0;
  const viaje = Number(tiempoEstimado) > 0
    ? Math.round(Number(tiempoEstimado))
    : minutosTrazo || minutosPorDistancia(puntosTiempo) || kmGuardados;
  const minutos = textoMinutosRuta(viaje + stops.length * 5);
  const leyenda = soloRectas
    ? "El número de cada pin es el orden de entrega. El pin verde B es la bodega. No se pudo trazar por calles: la línea naranja une las paradas en recta."
    : trazando
      ? "Trazando el recorrido por calles…"
      : "El número de cada pin es el orden de entrega. El pin verde B es la bodega. La línea naranja es el recorrido por calles.";

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <p className="px-3 pt-2 pb-0 text-base text-foreground">
        Tiempo de ruta estimado{minutos ? ` ${minutos}` : ""}
      </p>
      <p className="px-3 pb-2 text-xs text-muted-foreground">{leyenda}</p>
      {sinMapa ? (
        <div className="mx-3 mb-3 flex h-80 items-end rounded-md bg-muted p-3">
          <p className="text-sm text-foreground">
            {apagada
              ? "Google Maps está apagado. Las paradas siguen numeradas en la lista."
              : !key
                ? "Este build no trae VITE_GOOGLE_MAPS_API_KEY."
                : "Google no cargó el mapa."}
          </p>
        </div>
      ) : (
        <div ref={node} className="h-80 w-full bg-muted" />
      )}
    </div>
  );
}
