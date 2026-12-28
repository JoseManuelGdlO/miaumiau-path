import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { AlertCircle, Loader2, Sparkles, MapPin, Truck, Route } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { mapsService, AVISO_SIN_UBICAR } from '@/services/mapsService';
import { compareOneVsTwoDrivers, type Location } from '@/utils/vrpSolver';

// Utilidades para cálculo de distancias
interface Coordinates {
  lat: number;
  lng: number;
}

// Extraer partes útiles de una dirección completa:
// - streetAddress: calle y número
// - colonia: colonia/barrio si se puede inferir
// - codigo_postal: primer CP de 5 dígitos que aparezca
function parseAddressParts(rawAddress: string) {
  const raw = rawAddress || '';

  // Buscar código postal mexicano de 5 dígitos
  const cpMatch = raw.match(/\b(\d{5})\b/);
  const codigo_postal = cpMatch ? cpMatch[1] : undefined;

  // Partir por comas asumiendo formato común:
  // "Calle y número, Colonia, Ciudad, CP" (puede variar)
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const streetAddress = parts[0] ?? raw;
  const colonia = parts.length > 1 ? parts[1] : undefined;

  return { streetAddress, colonia, codigo_postal };
}

// Calcular distancia haversine entre dos puntos (en km)
function haversineDistance(coord1: Coordinates, coord2: Coordinates): number {
  const R = 6371; // Radio de la Tierra en km
  const dLat = (coord2.lat - coord1.lat) * Math.PI / 180;
  const dLon = (coord2.lng - coord1.lng) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(coord1.lat * Math.PI / 180) * Math.cos(coord2.lat * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Geocodificar una dirección usando el backend
const ESTADO_POR_CIUDAD: Record<string, string> = {
  durango: "Durango",
  chihuahua: "Chihuahua",
  "ciudad juarez": "Chihuahua",
  culiacan: "Sinaloa",
  guadalajara: "Jalisco",
  mazatlan: "Sinaloa",
  saltillo: "Coahuila",
};

function estadoParaGeo(nombre?: string, departamento?: string) {
  const clave = String(nombre || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (ESTADO_POR_CIUDAD[clave]) return ESTADO_POR_CIUDAD[clave];
  const dep = String(departamento || "").trim();
  if (!dep || /bodega|almacen|almacén|sucursal/i.test(dep)) return "";
  return dep;
}

function puntoNumero(raw?: { lat?: unknown; lng?: unknown } | null): Coordinates | null {
  const lat = Number(raw?.lat);
  const lng = Number(raw?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  return { lat, lng };
}

function esCentroCiudad(coords?: Coordinates | null, bodega?: Coordinates | null) {
  if (!coords || !bodega) return false;
  return Math.abs(coords.lat - bodega.lat) < 0.0003 && Math.abs(coords.lng - bodega.lng) < 0.0003;
}

function limpiarCalle(texto: string) {
  return String(texto || "")
    .replace(/#/g, " ")
    .replace(/\b(chedraui|walmart|soriana|bodega aurrera|colonia|col\.|local|-?sa\d+)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function geocodeAddress(
  address: string,
  ciudad?: string,
  colonia?: string,
  codigo_postal?: string,
  estado?: string,
  fkid_ciudad?: number,
): Promise<(Coordinates & { aproximado?: boolean }) | null> {
  const trimmedAddress = address?.trim();
  if (!trimmedAddress) {
    return null;
  }

  try {
    const response = await mapsService.geocodeAddress(
      trimmedAddress,
      ciudad,
      colonia,
      codigo_postal,
      estado,
      fkid_ciudad,
    );
    
    if (response.success && response.data) {
      return { lat: response.data.lat, lng: response.data.lng, aproximado: response.data.aproximado };
    }
    return null;
  } catch {
    return null;
  }
}

function consultaCompleta(opts: {
  address: string;
  ciudad?: string;
  colonia?: string;
  codigo_postal?: string;
  estado?: string;
}) {
  const calle = limpiarCalle(opts.address);
  const cpEnTexto = calle.match(/\b\d{5}\b/)?.[0] || "";
  const cp = cpEnTexto || opts.codigo_postal;
  return [cp, opts.colonia, calle, opts.ciudad, opts.estado, "México"].filter(Boolean).join(", ");
}

async function ubicarDireccion(opts: {
  address: string;
  ciudad?: string;
  colonia?: string;
  codigo_postal?: string;
  estado?: string;
  fkid_ciudad?: number;
  bodega?: Coordinates | null;
}) {
  const hit = await geocodeAddress(
    consultaCompleta(opts),
    opts.ciudad,
    opts.colonia,
    opts.codigo_postal,
    opts.estado,
    opts.fkid_ciudad,
  );
  if (!hit || hit.aproximado || esCentroCiudad(hit, opts.bodega)) return null;
  return hit;
}

// Calcular matriz de distancias usando el backend
async function calculateDistanceMatrix(
  origins: Coordinates[],
  destinations: Coordinates[]
): Promise<number[][] | null> {
  try {
    const response = await mapsService.calculateDistanceMatrix(origins, destinations);
    
    if (response.success && response.data) {
      return response.data.matrix.map(row =>
        row.map(element =>
          element.distance !== null ? element.distance : Infinity
        )
      );
    }
    return null;
  } catch (error) {
    console.error('Error calculando matriz de distancias:', error);
    return null;
  }
}

// Algoritmo Nearest Neighbor desde un punto de inicio específico
function nearestNeighborFromStart(
  orders: Order[],
  distanceMatrix: number[][],
  startIndex: number
): { route: number[]; totalDistance: number } {
  if (orders.length <= 1) return { route: [0], totalDistance: 0 };
  
  const n = orders.length;
  const visited = new Set<number>();
  const route: number[] = [startIndex];
  visited.add(startIndex);
  
  let currentIndex = startIndex;
  let totalDistance = 0;
  
  // Nearest Neighbor: siempre ir al punto más cercano no visitado
  while (visited.size < n) {
    let nearestIndex = -1;
    let nearestDistance = Infinity;
    
    for (let i = 0; i < n; i++) {
      if (!visited.has(i) && distanceMatrix[currentIndex][i] < nearestDistance) {
        nearestDistance = distanceMatrix[currentIndex][i];
        nearestIndex = i;
      }
    }
    
    if (nearestIndex !== -1) {
      route.push(nearestIndex);
      visited.add(nearestIndex);
      totalDistance += nearestDistance;
      currentIndex = nearestIndex;
    } else {
      break;
    }
  }
  
  return { route, totalDistance };
}

// Algoritmo de optimización de rutas probando todos los puntos como inicio
// Encuentra la mejor ruta sin importar el punto de inicio o fin
function optimizeRouteOrder(
  orders: Order[],
  distanceMatrix: number[][]
): number[] {
  if (orders.length <= 1) return [0];
  
  const n = orders.length;
  let bestRoute: number[] = [];
  let bestDistance = Infinity;
  
  // Probar cada punto como inicio y elegir la mejor ruta
  for (let startIndex = 0; startIndex < n; startIndex++) {
    const { route, totalDistance } = nearestNeighborFromStart(orders, distanceMatrix, startIndex);
    
    if (totalDistance < bestDistance) {
      bestDistance = totalDistance;
      bestRoute = route;
    }
  }
  
  return bestRoute;
}

// Algoritmo de optimización que siempre comienza desde la bodega (índice 0)
// La matriz de distancias incluye la bodega como primer elemento (índice 0)
function optimizeRouteFromWarehouse(
  numOrders: number,
  distanceMatrix: number[][]
): number[] {
  if (numOrders <= 0) return [0];
  
  // La matriz tiene: [bodega (0), pedido1 (1), pedido2 (2), ...]
  const n = numOrders + 1; // +1 por la bodega
  const warehouseIndex = 0;
  
  const visited = new Set<number>();
  const route: number[] = [warehouseIndex]; // Siempre comenzar desde la bodega
  visited.add(warehouseIndex);
  
  let currentIndex = warehouseIndex;
  
  // Nearest Neighbor: siempre ir al punto más cercano no visitado
  while (visited.size < n) {
    let nearestIndex = -1;
    let nearestDistance = Infinity;
    
    for (let i = 0; i < n; i++) {
      if (!visited.has(i) && distanceMatrix[currentIndex][i] < nearestDistance) {
        nearestDistance = distanceMatrix[currentIndex][i];
        nearestIndex = i;
      }
    }
    
    if (nearestIndex !== -1) {
      route.push(nearestIndex);
      visited.add(nearestIndex);
      currentIndex = nearestIndex;
    } else {
      break;
    }
  }
  
  return route;
}

// Agrupar pedidos en rutas usando clustering geográfico
function clusterOrders(
  orders: Order[],
  maxOrdersPerRoute: number = 8
): Order[][] {
  if (orders.length === 0) return [];
  
  // Si hay pocos pedidos, crear una sola ruta
  if (orders.length <= maxOrdersPerRoute) {
    return [orders];
  }
  
  // Clustering simple basado en proximidad geográfica
  const clusters: Order[][] = [];
  const used = new Set<number>();
  
  for (let i = 0; i < orders.length; i++) {
    if (used.has(i)) continue;
    
    const cluster: Order[] = [orders[i]];
    used.add(i);
    
    // Buscar pedidos cercanos
    for (let j = i + 1; j < orders.length && cluster.length < maxOrdersPerRoute; j++) {
      if (used.has(j)) continue;
      
      const order1 = orders[i];
      const order2 = orders[j];
      
      if (order1.coordinates && order2.coordinates) {
        const distance = haversineDistance(order1.coordinates, order2.coordinates);
        
        // Si están a menos de 5km, agregar al cluster
        if (distance < 5) {
          cluster.push(orders[j]);
          used.add(j);
        }
      }
    }
    
    clusters.push(cluster);
  }
  
  // Si quedan pedidos sin agrupar, agregarlos al cluster más cercano
  for (let i = 0; i < orders.length; i++) {
    if (used.has(i)) continue;
    
    let nearestClusterIndex = 0;
    let nearestDistance = Infinity;
    
    for (let j = 0; j < clusters.length; j++) {
      if (clusters[j].length >= maxOrdersPerRoute) continue;
      
      const clusterCenter = clusters[j][0];
      if (clusterCenter.coordinates && orders[i].coordinates) {
        const distance = haversineDistance(clusterCenter.coordinates, orders[i].coordinates);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestClusterIndex = j;
        }
      }
    }
    
    if (clusters[nearestClusterIndex].length < maxOrdersPerRoute) {
      clusters[nearestClusterIndex].push(orders[i]);
      used.add(i);
    } else {
      // Crear nuevo cluster si es necesario
      clusters.push([orders[i]]);
      used.add(i);
    }
  }
  
  return clusters;
}

interface Order {
  id: number;
  orderNumber: string;
  customer: string;
  address: string;
  zone: string;
  coordinates: { lat: number; lng: number };
  total: number;
  products: string;
  estado?: string; // Estado/departamento
  ciudad?: string; // Nombre de la ciudad
  horario?: string | null;
  geocode_precision?: string | null;
  coordenadas_verificadas?: boolean;
  colonia?: string;
  codigo_postal?: string;
}

function pinChueco(order: Order) {
  const prec = String(order.geocode_precision || "");
  return prec === "APPROXIMATE" && !order.coordenadas_verificadas;
}

const CORTE_TARDE_MIN = 12 * 60;

function rangoHorario(horario?: string | null) {
  const match = String(horario || "").match(/(\d{1,2}):(\d{2})/);
  if (!match) return 1;
  const minutos = Number(match[1]) * 60 + Number(match[2]);
  return minutos >= CORTE_TARDE_MIN ? 2 : 0;
}

function mananaLuegoTarde(lista: Order[]) {
  return lista.slice().sort((a, b) => rangoHorario(a.horario) - rangoHorario(b.horario));
}

interface AIRouteOptimizerProps {
  orders: Order[];
  city: string;
  cityInfo?: {
    id: number;
    nombre: string;
    departamento: string;
    direccion_operaciones: string;
    codigo_postal_operaciones?: string | null;
    entregas_por_horario?: boolean;
    prioridad_ruta?: string;
  };
  date: string;
  driversAvailable: number;
  drivers?: { id: number; nombre_completo: string }[];
  onRoutesGenerated: (routes: { [key: string]: Order[] }, opts?: { driverId?: number; prioridad?: 'hora' | 'distancia' | 'circular'; cierre?: 'ultima' | 'bodega' }) => void;
}

const UN_SOLO_HASTA = 8;

const AIRouteOptimizer: React.FC<AIRouteOptimizerProps> = ({
  orders,
  city,
  cityInfo,
  date,
  driversAvailable,
  drivers = [],
  onRoutesGenerated
}) => {
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [driverId, setDriverId] = useState("auto");
  const [prioridad, setPrioridad] = useState<'hora' | 'distancia' | 'circular'>('circular');
  const [cierre, setCierre] = useState<'ultima' | 'bodega'>('bodega');
  const [error, setError] = useState("");
  const [lastOptimization, setLastOptimization] = useState<{
    routes: { [key: string]: Order[] };
    summary: string;
  } | null>(null);

  const optimizeRoutes = async () => {
    if (orders.length === 0) {
      setError('No hay pedidos para optimizar en esta ciudad/fecha');
      return;
    }

    if (driversAvailable < 1) {
      setError('No hay repartidores disponibles. Agrega al menos uno antes de optimizar.');
      return;
    }

    if (!cityInfo || !cityInfo.direccion_operaciones) {
      setError('No se encontró la dirección de la bodega para esta ciudad');
      return;
    }

    setError("");
    setIsOptimizing(true);

    try {
      // Paso 0: Geocodificar la dirección de la bodega (punto de inicio)
      const estado = estadoParaGeo(cityInfo.nombre, cityInfo.departamento);
      const warehouseCoords = puntoNumero(await ubicarDireccion({
        address: cityInfo.direccion_operaciones,
        ciudad: cityInfo.nombre,
        codigo_postal: cityInfo.codigo_postal_operaciones || undefined,
        estado,
        fkid_ciudad: cityInfo.id,
      }));

      if (!warehouseCoords) {
        throw new Error(`No se pudo ubicar la bodega (${cityInfo.direccion_operaciones}, ${cityInfo.nombre}). Revisa ese dato en Ciudades.`);
      }

      const ordersWithCoordinates: Order[] = [];
      const noUbicados: Order[] = [];
      const sinUbicar: string[] = [];

      for (const order of orders) {
        if (pinChueco(order)) {
          sinUbicar.push(order.orderNumber || String(order.id));
          noUbicados.push(order);
          continue;
        }
        let coords = puntoNumero(order.coordinates);
        if (coords && haversineDistance(coords, warehouseCoords) > 25) coords = null;
        if (!coords || esCentroCiudad(coords, warehouseCoords)) {
          const partes = parseAddressParts(order.address);
          const geocoded = await ubicarDireccion({
            address: order.address,
            ciudad: order.ciudad || cityInfo.nombre,
            colonia: order.colonia || partes.colonia,
            codigo_postal: order.codigo_postal || partes.codigo_postal,
            estado: estadoParaGeo(order.ciudad || cityInfo.nombre, order.estado),
            fkid_ciudad: cityInfo.id,
            bodega: warehouseCoords,
          });
          coords = puntoNumero(geocoded);
        }
        if (!coords || esCentroCiudad(coords, warehouseCoords) || haversineDistance(coords, warehouseCoords) > 25) {
          sinUbicar.push(order.orderNumber || String(order.id));
          noUbicados.push(order);
          continue;
        }

        ordersWithCoordinates.push({
          ...order,
          coordinates: coords
        });
      }

      const optimizedRoutes: { [key: string]: Order[] } = {};
      const ordenar = (lista: Order[]) => (prioridad === 'hora' ? mananaLuegoTarde(lista) : lista);
      let driversToUse = 1;
      let comparisonReason = 'Sin coordenadas suficientes para comparar 1 vs 2 repartidores.';
      let comparisonLabel = '1 driver';

      if (ordersWithCoordinates.length === 0) {
        optimizedRoutes['A'] = noUbicados;
      } else {
        const locations: Location[] = [
          {
            lat: warehouseCoords.lat,
            lng: warehouseCoords.lng,
            label: cityInfo.nombre || 'Bodega',
            address: cityInfo.direccion_operaciones
          },
          ...ordersWithCoordinates.map(o => ({
            lat: o.coordinates.lat,
            lng: o.coordinates.lng,
            label: o.orderNumber || `Pedido ${o.id}`,
            address: o.address
          }))
        ];

        const comparison = await compareOneVsTwoDrivers(locations);
        console.log('[AI ROUTES] Resultado comparación 1 vs 2 repartidores:', comparison);
        const recommendedDrivers = comparison.recommendation === '2 drivers' ? 2 : 1;
        const forceOne = ordersWithCoordinates.length <= UN_SOLO_HASTA || driverId !== 'auto';
        driversToUse = forceOne ? 1 : Math.min(driversAvailable, recommendedDrivers);
        comparisonReason = comparison.reason;
        comparisonLabel = comparison.recommendation;
        if (comparison.recommendation === '2 drivers' && driversAvailable < 2) {
          console.warn('[AI ROUTES] La IA recomienda 2 repartidores, pero solo hay 1 disponible. Se usará 1 repartidor.');
        }

        if (driversToUse === 1) {
          const route = comparison.oneDriver.routes[0];
          if (route && route.stops.length > 1) {
            const ordersForRoute: Order[] = [];
            for (const stopIndex of route.stops) {
              if (stopIndex === 0) continue;
              const orderIdx = stopIndex - 1;
              const order = ordersWithCoordinates[orderIdx];
              if (order) ordersForRoute.push(order);
            }
            optimizedRoutes['A'] = ordenar(ordersForRoute);
          }
        } else {
          let routeKeyCharCode = 'A'.charCodeAt(0);
          for (const route of comparison.twoDrivers.routes) {
            if (!route || route.stops.length <= 1) continue;
            const ordersForRoute: Order[] = [];
            for (const stopIndex of route.stops) {
              if (stopIndex === 0) continue;
              const orderIdx = stopIndex - 1;
              const order = ordersWithCoordinates[orderIdx];
              if (order) ordersForRoute.push(order);
            }
            if (ordersForRoute.length > 0) {
              const routeKey = String.fromCharCode(routeKeyCharCode);
              optimizedRoutes[routeKey] = ordenar(ordersForRoute);
              routeKeyCharCode++;
            }
          }
        }
      }

      if (noUbicados.length && ordersWithCoordinates.length > 0) {
        const firstKey = Object.keys(optimizedRoutes)[0] || 'A';
        optimizedRoutes[firstKey] = [...(optimizedRoutes[firstKey] || []), ...noUbicados];
      }

      const totalOrdersOptimized = Object.values(optimizedRoutes).reduce(
        (sum, arr) => sum + arr.length,
        0
      );

      const summary =
        `Se optimizaron ${totalOrdersOptimized} pedidos usando ${driversToUse} repartidor(es). ` +
        `Recomendación de IA: ${comparisonLabel}. ` +
        `Motivo: ${comparisonReason}` +
        (sinUbicar.length
          ? ` ${sinUbicar.length} pedido(s) no se ubicaron (${sinUbicar.join(', ')}). ${AVISO_SIN_UBICAR}`
          : '');

      setLastOptimization({
        routes: optimizedRoutes,
        summary: summary
      });

      const chosenId = Number(driverId);
      const assigned = driverId !== 'auto'
        && Number.isFinite(chosenId)
        && drivers.some((driver) => driver.id === chosenId);
      if (assigned) {
        onRoutesGenerated(optimizedRoutes, {
          driverId: chosenId,
          prioridad,
          cierre: prioridad === 'circular' ? 'bodega' : cierre,
        });
      } else {
        onRoutesGenerated(optimizedRoutes, {
          prioridad,
          cierre: prioridad === 'circular' ? 'bodega' : cierre,
        });
      }

    } catch (error) {
      console.error('Error optimizando rutas:', error);
      setError(error instanceof Error ? error.message : "No se pudo optimizar la ruta.");
    } finally {
      setIsOptimizing(false);
    }
  };

  return (
    <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-background">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />
          Optimización Inteligente de Rutas
        </CardTitle>
        <CardDescription>
          Optimiza rutas automáticamente usando Google Maps para calcular distancias reales y encontrar la ruta más eficiente para {city}. La API Key debe estar configurada en el servidor.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Optimization Status */}
        <div className="grid grid-cols-2 gap-4 py-3 border rounded-lg bg-card/50">
          <div className="text-center">
            <div className="flex items-center justify-center gap-2">
              <MapPin className="h-4 w-4 text-primary" />
              <span className="font-medium">{orders.length}</span>
            </div>
            <p className="text-xs text-muted-foreground">Pedidos</p>
          </div>
          <div className="text-center">
            <div className="flex items-center justify-center gap-2">
              <Truck className="h-4 w-4 text-primary" />
              <span className="font-medium">{Math.ceil(orders.length / 8)}</span>
            </div>
            <p className="text-xs text-muted-foreground">Rutas Estimadas</p>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Repartidor</Label>
          <Select value={driverId} onValueChange={setDriverId}>
            <SelectTrigger><SelectValue placeholder="Sin asignar" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Sin asignar · elige en la tarjeta</SelectItem>
              {drivers.map((driver) => (
                <SelectItem key={driver.id} value={String(driver.id)}>{driver.nombre_completo}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Si no eliges uno, la ruta queda sin repartidor. 8 pedidos o menos salen en una sola ruta.</p>
        </div>
        <div className="space-y-2">
          <Label>Cómo armar la ruta</Label>
          <Select value={prioridad} onValueChange={(value) => {
            const next = value === 'hora' ? 'hora' : value === 'circular' ? 'circular' : 'distancia';
            setPrioridad(next);
            if (next === 'circular') setCierre('bodega');
          }}>
            <SelectTrigger>
              <span>{prioridad === 'distancia' ? 'Más rápida' : prioridad === 'circular' ? 'En círculo' : 'Por horario'}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="circular" className="items-start whitespace-normal py-2">
                <span className="flex flex-col gap-0.5">
                  <span>En círculo</span>
                  <span className="text-xs text-muted-foreground">Ignora el horario preferente. Sale por la colonia, barre la periferia y deja el centro al volver a la bodega (mismo criterio que Spoke).</span>
                </span>
              </SelectItem>
              <SelectItem value="distancia" className="items-start whitespace-normal py-2">
                <span className="flex flex-col gap-0.5">
                  <span>Más rápida</span>
                  <span className="text-xs text-muted-foreground">Mismo barrido que en círculo: el más corto en calle, sin horario. Un día sale al sur, otro al norte, según esos pedidos.</span>
                </span>
              </SelectItem>
              <SelectItem value="hora" className="items-start whitespace-normal py-2">
                <span className="flex flex-col gap-0.5">
                  <span>Por horario</span>
                  <span className="text-xs text-muted-foreground">Mismo barrido Spoke, pero mañana completa y luego tarde. Los sin preferencia van en el hueco que menos desvío agrega.</span>
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Dónde termina</Label>
          <Select
            value={prioridad === 'circular' ? 'bodega' : cierre}
            onValueChange={(value) => setCierre(value === 'bodega' ? 'bodega' : 'ultima')}
            disabled={prioridad === 'circular'}
          >
            <SelectTrigger>
              <span>{(prioridad === 'circular' || cierre === 'bodega') ? 'Vuelve a la bodega' : 'Última entrega'}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ultima" className="items-start whitespace-normal py-2">
                <span className="flex flex-col gap-0.5">
                  <span>Última entrega</span>
                  <span className="text-xs text-muted-foreground">Sale de la bodega y termina en el último pedido.</span>
                </span>
              </SelectItem>
              <SelectItem value="bodega" className="items-start whitespace-normal py-2">
                <span className="flex flex-col gap-0.5">
                  <span>Vuelve a la bodega</span>
                  <span className="text-xs text-muted-foreground">El trazo cierra en la bodega después de la última parada.</span>
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>No se pudo optimizar</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {/* Optimization Button */}
        <Button
          onClick={optimizeRoutes}
          disabled={orders.length === 0 || driversAvailable < 1 || isOptimizing}
          className="w-full gap-2"
          title={
            orders.length === 0
              ? "No hay pedidos para optimizar"
              : driversAvailable < 1
                ? "No hay repartidores disponibles"
                : ""
          }
        >
          {isOptimizing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Optimizando con IA...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Optimizar Rutas con IA
            </>
          )}
        </Button>

        {/* Results */}
        {lastOptimization && (
          <Alert className="border-success/20 bg-success/5">
            <Route className="h-4 w-4" />
            <AlertDescription>
              <div className="space-y-3">
                <div>
                  <strong>Rutas Generadas:</strong> {Object.keys(lastOptimization.routes).length}
                </div>
                
                <div className="flex flex-wrap gap-2">
                  {Object.keys(lastOptimization.routes).map(routeId => (
                    <Badge key={routeId} variant="secondary">
                      Ruta {routeId}: {lastOptimization.routes[routeId].length} pedidos
                    </Badge>
                  ))}
                </div>

                <div className="text-sm text-muted-foreground">
                  <strong>Estrategia:</strong> {lastOptimization.summary}
                </div>
              </div>
            </AlertDescription>
          </Alert>
        )}

        {/* Warning if no drivers */}
        {driversAvailable === 0 && (
          <Alert>
            <Truck className="h-4 w-4" />
            <AlertTitle>Sin repartidores</AlertTitle>
            <AlertDescription className="text-sm">
              No hay repartidores disponibles. Agrega al menos uno antes de optimizar.
            </AlertDescription>
          </Alert>
        )}

        {/* Info Alert */}
        <Alert>
          <Sparkles className="h-4 w-4" />
          <AlertDescription className="text-sm">
            <strong>¿Cómo funciona?</strong> En círculo y más rápida arman el recorrido geográfico (colonia → periferia → centro al volver), sin mirar horario. Por horario usa el mismo barrido, primero la mañana y después la tarde.
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  );
};

export default AIRouteOptimizer;