import { falloHttp } from '@/lib/api-error';
import { config } from '../config/environment';
import { authService } from './authService';
import type { GeocodePrecision } from './ordersService';
import { busquedaDe, type DireccionPartes } from '@/lib/direccionPedido';

const API_BASE_URL = config.apiBaseUrl;

export const AVISO_SIN_UBICAR = 'Esa dirección no se encontró en el mapa de esa ciudad. Comunícate a soporte para confirmarla.';

export function cpDeDireccion(texto: string) {
  return String(texto || '').match(/\b(\d{5})\b/)?.[1] || '';
}

export function direccionConCp(direccion: string, cp?: string) {
  const d = String(direccion || '').trim();
  const c = String(cp || '').replace(/\D/g, '').slice(0, 5);
  if (!c) return d;
  if (d.includes(c)) return d;
  return `${d}, ${c}`;
}

export async function pinDeDireccion(
  address: string,
  ciudad?: string,
  codigo_postal?: string,
  estado?: string,
  colonia?: string,
): Promise<boolean | null> {
  const punto = await ubicarDireccion(address, ciudad, codigo_postal, estado, colonia);
  if (punto === false || punto === null) return punto;
  return true;
}

export async function ubicarDireccion(
  address: string,
  ciudad?: string,
  codigo_postal?: string,
  estado?: string,
  colonia?: string,
  fkid_ciudad?: number,
): Promise<{ lat: number; lng: number; place_id?: string | null; geocode_precision?: string | null } | false | null> {
  try {
    const res = await mapsService.geocodeAddress(address, ciudad, colonia, codigo_postal, estado, fkid_ciudad);
    if (res?.success && res.data?.lat != null && res.data?.lng != null) {
      return {
        lat: res.data.lat,
        lng: res.data.lng,
        place_id: res.data.place_id || null,
        geocode_precision: res.data.geocode_precision || (res.data.aproximado ? "APPROXIMATE" : "ROOFTOP"),
      };
    }
    return false;
  } catch (error) {
    const status = error && typeof error === "object" && "status" in error
      ? Number((error as { status: number }).status)
      : 0;
    return status === 422 ? false : null;
  }
}

export async function pinDelFormulario(opts: {
  escrita: string;
  partes: DireccionPartes;
  codigoPostal: string;
  ciudad?: string;
  estado?: string;
  fkid_ciudad?: number;
  pin?: { lat: number; lng: number; place_id?: string | null; geocode_precision?: GeocodePrecision | null; coordenadas_verificadas?: boolean } | null;
}) {
  const listo = Boolean(opts.pin?.lat != null && opts.pin?.lng != null && (opts.pin.place_id || opts.pin.coordenadas_verificadas));
  if (listo && opts.pin) return { pin: opts.pin, sinUbicar: false };
  const hallado = await ubicarDireccion(
    busquedaDe(opts.escrita, opts.partes, opts.codigoPostal, opts.ciudad, opts.estado),
    opts.ciudad,
    opts.codigoPostal,
    opts.estado,
    opts.partes.colonia || undefined,
    opts.fkid_ciudad,
  );
  if (hallado && hallado !== null) {
    return {
      pin: {
        lat: hallado.lat,
        lng: hallado.lng,
        place_id: hallado.place_id,
        geocode_precision: (hallado.geocode_precision as GeocodePrecision | null) || "ROOFTOP",
        coordenadas_verificadas: false,
      },
      sinUbicar: false,
    };
  }
  return { pin: null, sinUbicar: hallado === false };
}

interface Coordinates {
  lat: number;
  lng: number;
}

export type SugerenciaDireccion = {
  texto: string;
  formatted_address?: string;
  calle?: string;
  colonia?: string;
  numero?: string;
  codigo_postal?: string;
  lat?: number | null;
  lng?: number | null;
  place_id?: string | null;
  geocode_precision?: string | null;
};

interface GeocodeResponse {
  success: boolean;
  data: {
    lat: number;
    lng: number;
    formatted_address?: string;
    aproximado?: boolean;
    place_id?: string | null;
    geocode_precision?: string | null;
  };
}

interface DistanceMatrixResponse {
  success: boolean;
  data: {
    matrix: Array<Array<{
      distance: number | null; // en km
      duration: number | null; // en minutos
      status: string;
    }>>;
    origin_addresses: string[];
    destination_addresses: string[];
  };
}

interface GeocodeMultipleResponse {
  success: boolean;
  data: Array<{
    address: string;
    success: boolean;
    lat?: number;
    lng?: number;
    formatted_address?: string;
    error?: string;
  }>;
}

class MapsService {
  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = authService.getToken();
    
    if (!token) {
      throw new Error('No hay token de autenticación');
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        ...options.headers,
      },
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Error desconocido' }));
      throw falloHttp(response, error);
    }

    return response.json();
  }

  async geocodeAddress(
    address: string,
    ciudad?: string,
    colonia?: string,
    codigo_postal?: string,
    estado?: string,
    fkid_ciudad?: number,
  ): Promise<GeocodeResponse> {
    return this.request<GeocodeResponse>('/maps/geocode', {
      method: 'POST',
      body: JSON.stringify({ address, ciudad, colonia, codigo_postal, estado, fkid_ciudad }),
    });
  }

  async sugerirDireccion(
    q: string,
    tipo: 'calle' | 'colonia' | 'direccion',
    ciudad?: string,
    estado?: string,
  ): Promise<SugerenciaDireccion[]> {
    const res = await this.request<{ success: boolean; data: SugerenciaDireccion[] }>('/maps/sugerencias', {
      method: 'POST',
      body: JSON.stringify({ q, tipo, ciudad, estado }),
    });
    return res.data || [];
  }

  async geocodeMultipleAddresses(
    addresses: Array<string | { address: string; ciudad?: string; colonia?: string; codigo_postal?: string }>
  ): Promise<GeocodeMultipleResponse> {
    return this.request<GeocodeMultipleResponse>('/maps/geocode-multiple', {
      method: 'POST',
      body: JSON.stringify({ addresses }),
    });
  }

  async calculateDistanceMatrix(
    origins: Coordinates[],
    destinations: Coordinates[]
  ): Promise<DistanceMatrixResponse> {
    return this.request<DistanceMatrixResponse>('/maps/distance-matrix', {
      method: 'POST',
      body: JSON.stringify({ origins, destinations }),
    });
  }

  async getTrazado(rutaId: number) {
    const payload = await this.request<{ success: boolean; data: {
      ruta_id: number;
      franja: "manana" | "tarde";
      ciudad: string | null;
      repartidor: { id: number | null; lat: number | null; lng: number | null; ubicacion_at: string | null };
      paradas: { orden: number; pedido_id: number; numero: string | null; lat: number; lng: number; estado_entrega: string }[];
      polyline: Coordinates[];
      eta: { pedido_id: number; numero: string | null; minutos: number; km: number | null } | null;
      sin_coords: { pedido_id: number; direccion: string | null }[];
    } }>(`/rutas/${rutaId}/trazado`);
    return payload.data;
  }
}

export const mapsService = new MapsService();

