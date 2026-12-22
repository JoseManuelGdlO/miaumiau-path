import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";
// import RouteMap from "@/components/RouteMap";
import AIRouteOptimizer from "@/components/AIRouteOptimizer";
import { MapaRutaPlaneada } from "@/components/MapaRutaPlaneada";
import { DraggableOrderCard } from "@/components/DraggableOrderCard";
import { DraggableAssignedOrderCard } from "@/components/DraggableAssignedOrderCard";
import { DraggableDriverCard } from "@/components/DraggableDriverCard";
import { FlujoPasos } from "@/components/FlujoPasos";
import { AgregarPedidosRuta } from "@/components/AgregarPedidosRuta";
import { DropZone } from "@/components/DropZone";
import { DndContext, DragEndEvent, DragOverEvent, DragOverlay, DragStartEvent, closestCenter } from '@dnd-kit/core';
import { MapPin, Truck, Plus, Users, MoreHorizontal, Calendar, Navigation, Sparkles, Loader2, ChevronDown, ChevronUp, Download, Trash2, X, User } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { descargarHoja, hojaDesdeRuta } from "@/lib/hojaRuta";
import { MAX_PARADAS_DIA, textoCupo } from "@/lib/agenda";
import { routesService, Route, AvailableDriver, AvailableOrder } from "@/services/routesService";
import { usersService } from "@/services/usersService";
import { driversService, Driver } from "@/services/driversService";
import { citiesService } from "@/services/citiesService";

// Interfaz para repartidores disponibles (versión simplificada)
interface AvailableDriverSimple {
  id: number;
  codigo_repartidor: string;
  nombre_completo: string;
  tipo_vehiculo: string;
  capacidad_carga: number;
  calificacion_promedio: number;
  total_entregas: number;
  es_prueba?: boolean;
}

function sinPrueba<T extends { es_prueba?: boolean }>(rows: T[] | undefined) {
  return (rows || []).filter((row) => !row.es_prueba);
}
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { canCreate, canEdit, canDelete, canViewStats } from "@/utils/permissions";

function claseEstadoRuta(estado?: string) {
  if (estado === "en_progreso") return "border-transparent bg-sky-100 text-sky-800";
  if (estado === "completada") return "border-transparent bg-emerald-100 text-emerald-800";
  if (estado === "cancelada") return "border-transparent bg-red-100 text-red-800";
  return "border-transparent bg-violet-100 text-violet-800";
}

function claseEstadoEntrega(estado?: string) {
  if (estado === "entregado") return "border-transparent bg-emerald-100 text-emerald-800";
  if (estado === "en_camino") return "border-transparent bg-sky-100 text-sky-800";
  if (estado === "fallido") return "border-transparent bg-red-100 text-red-800";
  return "border-transparent bg-amber-100 text-amber-800";
}

function fechaDeRuta(value?: string) {
  return String(value || "").slice(0, 10);
}

function siguienteNombre(nombres: string[], fecha: string) {
  const dia = fechaDeRuta(fecha);
  const usados = new Set(nombres);
  let n = 1;
  while (usados.has(`${dia} · ${n}`)) n += 1;
  return `${dia} · ${n}`;
}

function esNombrePlantilla(nombre: string) {
  const n = String(nombre || "").trim();
  return /^Ruta Manual\b/i.test(n)
    || /^Ruta [A-Z](?:\s*-|$)/.test(n)
    || /^Ruta \d+(\s*-\s*\d{4}-\d{2}-\d{2})?$/i.test(n);
}

function cambiosDeNombre(rutas: Pick<Route, "id" | "nombre_ruta" | "fecha_ruta">[]) {
  const count = new Map<string, number>();
  for (const ruta of rutas) count.set(ruta.nombre_ruta, (count.get(ruta.nombre_ruta) || 0) + 1);
  const usados = new Set(
    rutas
      .filter((ruta) => !esNombrePlantilla(ruta.nombre_ruta) && count.get(ruta.nombre_ruta) === 1)
      .map((ruta) => ruta.nombre_ruta),
  );
  const cambios: { id: number; nombre_ruta: string }[] = [];
  for (const ruta of [...rutas].sort((a, b) => a.id - b.id)) {
    if (!esNombrePlantilla(ruta.nombre_ruta) && (count.get(ruta.nombre_ruta) || 0) === 1) continue;
    const nombre = siguienteNombre([...usados], ruta.fecha_ruta);
    usados.add(nombre);
    if (nombre !== ruta.nombre_ruta) cambios.push({ id: ruta.id, nombre_ruta: nombre });
  }
  return cambios;
}

async function persistirNombresUnicos(rutas: Route[]) {
  const cambios = cambiosDeNombre(rutas);
  if (!cambios.length) return rutas;
  await Promise.all(cambios.map((cambio) => routesService.updateRoute(cambio.id, { nombre_ruta: cambio.nombre_ruta })));
  const byId = new Map(cambios.map((cambio) => [cambio.id, cambio.nombre_ruta]));
  return rutas.map((ruta) => (byId.has(ruta.id) ? { ...ruta, nombre_ruta: byId.get(ruta.id)! } : ruta));
}

function textoEstadoEntrega(estado?: string) {
  if (estado === "entregado") return "Entregado";
  if (estado === "en_camino") return "En camino";
  if (estado === "fallido") return "Fallido";
  return "Pendiente";
}

function pesos(value?: number | string | null) {
  return `$${Number(value || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function puntoCliente(cliente?: { lat?: number | null; lng?: number | null } | null) {
  const lat = Number(cliente?.lat);
  const lng = Number(cliente?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return undefined;
  return { lat, lng };
}

function pinDeNotas(notas?: string | null) {
  const pin = String(notas || "").match(/^pin:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  if (!pin) return undefined;
  return { lat: Number(pin[1]), lng: Number(pin[2]) };
}

function mismaDireccion(a?: string | null, b?: string | null) {
  return String(a || "").trim().toLowerCase() !== "" && String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

function puntoPedido(order?: { notas?: string | null; lat?: number | null; lng?: number | null; direccion_entrega?: string | null; cliente?: { lat?: number | null; lng?: number | null; direccion_entrega?: string | null } | null } | null) {
  return pinDeNotas(order?.notas)
    || puntoCliente(order)
    || (mismaDireccion(order?.direccion_entrega, order?.cliente?.direccion_entrega) ? puntoCliente(order?.cliente) : undefined);
}

function paradasDeRuta(pedidos: Route["pedidos"]) {
  const vistos = new Map<string, string>();
  return (pedidos || []).map((parada) => {
    const direccion = parada.pedido?.direccion_entrega || "";
    const propio = puntoCliente({ lat: parada.lat, lng: parada.lng }) || puntoCliente(parada.pedido);
    const clave = propio ? `${propio.lat.toFixed(5)},${propio.lng.toFixed(5)}` : "";
    const previa = clave ? vistos.get(clave) : undefined;
    if (clave && !previa) vistos.set(clave, direccion.trim().toLowerCase());
    const repetido = Boolean(previa && previa !== direccion.trim().toLowerCase());
    return {
      lat: repetido ? undefined : propio?.lat,
      lng: repetido ? undefined : propio?.lng,
      orden_entrega: parada.orden_entrega,
      numero: parada.pedido?.numero_pedido,
      direccion,
    };
  });
}

function irAlMapa(rutaId: number) {
  document.getElementById(`mapa-ruta-${rutaId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
}

const RouteManagement = () => {
  const { toast } = useToast();
  const [borrarRuta, setBorrarRuta] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const [selectedCity, setSelectedCity] = useState(searchParams.get("ciudad") || "");
  const [selectedDate, setSelectedDate] = useState(searchParams.get("fecha") || new Date().toISOString().split("T")[0]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [drivers, setDrivers] = useState<(Driver | AvailableDriverSimple)[]>([]);
  const [availableOrders, setAvailableOrders] = useState<AvailableOrder[]>([]);
  const [cities, setCities] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draggedItem, setDraggedItem] = useState<any>(null);
  const [collapsedRoutes, setCollapsedRoutes] = useState<Set<number>>(new Set());
  const [expandedOrderDetails, setExpandedOrderDetails] = useState<Set<number>>(new Set());
  const [rutaModal, setRutaModal] = useState<number | null>(null);
  const [asignando, setAsignando] = useState(false);
  const [focusRutaId, setFocusRutaId] = useState<number | null>(null);
  const [guardandoRuta, setGuardandoRuta] = useState<number | null>(null);
  const paradaRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  // Cargar datos iniciales
  useEffect(() => {
    loadInitialData();
  }, []);

  // Cargar datos cuando cambian los filtros
  useEffect(() => {
    if (selectedCity && selectedDate) {
      loadRouteData();
    }
  }, [selectedCity, selectedDate]);

  useEffect(() => {
    const ruta = searchParams.get("ruta");
    if (!ruta || !routes.some((route) => String(route.id) === ruta)) return;
    document.getElementById(`ruta-${ruta}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [routes, searchParams]);

  useEffect(() => {
    if (focusRutaId == null) return;
    const el = document.getElementById(`ruta-${focusRutaId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    setFocusRutaId(null);
  }, [focusRutaId, routes]);

  const loadInitialData = async () => {
    try {
      setLoading(true);

      // Cargar ciudades
      const citiesResponse = await citiesService.getAllCities();
      if (citiesResponse.success) {
        setCities(citiesResponse.data.cities);
      }

      // Cargar repartidores disponibles
      if (selectedCity) {
        const driversResponse = await driversService.getAvailableDrivers(parseInt(selectedCity));
        if (driversResponse.success) {
          setDrivers(sinPrueba(driversResponse.data));
        }
      } else {
        // Si no hay ciudad seleccionada, cargar todos los repartidores
        const driversResponse = await driversService.getAllDrivers();
        if (driversResponse.success) {
          setDrivers(sinPrueba(driversResponse.data.repartidores));
        }
      }

      // Cargar estadísticas (si el endpoint está disponible)
      try {
        const statsResponse = await routesService.getRouteStats(selectedDate, selectedCity ? parseInt(selectedCity) : undefined);
        if (statsResponse.success) {
          setStats(statsResponse.data);
        }
      } catch (error) {
        console.log('Estadísticas no disponibles:', error);
      }
    } catch (error) {
      console.error('Error cargando datos iniciales:', error);
      toast({
        title: "Error",
        description: "No se pudieron cargar los datos iniciales",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const loadRouteData = async () => {
    if (!selectedCity || !selectedDate) return;

    try {
      setLoading(true);
      
      // Cargar rutas del día
      const routesResponse = await routesService.getRoutesByDate(selectedDate, parseInt(selectedCity));
      if (routesResponse.success) {
        const raw = routesResponse.data.rutas || [];
        try {
          setRoutes(await persistirNombresUnicos(raw));
        } catch {
          setRoutes(raw);
        }
      }

      // Cargar pedidos no asignados
      const ordersResponse = await routesService.getUnassignedOrdersByDate(selectedDate, parseInt(selectedCity));
      if (ordersResponse.success) {
        setAvailableOrders(ordersResponse.data.pedidos || []);
      }

      // Cargar repartidores disponibles para la ciudad seleccionada
      const driversResponse = await driversService.getAvailableDrivers(parseInt(selectedCity));
      if (driversResponse.success) {
        setDrivers(sinPrueba(driversResponse.data));
      }
    } catch (error) {
      console.error('Error cargando datos de rutas:', error);
      toast({
        title: "Error",
        description: "No se pudieron cargar las rutas",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const loadRouteDataSilently = async () => {
    if (!selectedCity || !selectedDate) return;

    try {
      // Cargar rutas del día
      const routesResponse = await routesService.getRoutesByDate(selectedDate, parseInt(selectedCity));
      if (routesResponse.success) {
        const raw = routesResponse.data.rutas || [];
        try {
          setRoutes(await persistirNombresUnicos(raw));
        } catch {
          setRoutes(raw);
        }
      }

      // Cargar pedidos no asignados
      const ordersResponse = await routesService.getUnassignedOrdersByDate(selectedDate, parseInt(selectedCity));
      if (ordersResponse.success) {
        setAvailableOrders(ordersResponse.data.pedidos || []);
      }

      // Cargar repartidores disponibles para la ciudad seleccionada
      const driversResponse = await driversService.getAvailableDrivers(parseInt(selectedCity));
      if (driversResponse.success) {
        setDrivers(sinPrueba(driversResponse.data));
      }
    } catch (error) {
      console.error('Error cargando datos de rutas en background:', error);
      // Solo mostrar error si es crítico, no para operaciones de drag and drop
    }
  };

  const assignDriverToRoute = async (routeId: string, driverId: number, showToast: boolean = false) => {
    try {
      const response = await routesService.updateRoute(parseInt(routeId), {
        fkid_repartidor: driverId
      });
      
      if (response.success) {
        if (showToast) {
          toast({
            title: "Repartidor asignado",
            description: "El repartidor ha sido asignado a la ruta exitosamente",
          });
        }
        // Recargar datos en background sin mostrar loading
        loadRouteDataSilently();
      }
    } catch (error) {
      console.error('Error asignando repartidor:', error);
      toast({
        title: "Error",
        description: "No se pudo asignar el repartidor",
        variant: "destructive"
      });
    }
  };

  const unassignDriverFromRoute = async (routeId: string, showToast: boolean = true) => {
    try {
      console.log('🚚 Desasignando repartidor de ruta:', { routeId });
      
      const response = await routesService.unassignDriverFromRoute(parseInt(routeId));
      
      console.log('📡 Respuesta del backend:', response);
      
      if (response.success) {
        if (showToast) {
          toast({
            title: "Repartidor desasignado",
            description: "El repartidor ha sido removido de la ruta exitosamente",
          });
        }
        // Recargar datos en background sin mostrar loading
        loadRouteDataSilently();
      } else {
        toast({
          title: "Error",
          description: response.message || "No se pudo desasignar el repartidor",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('❌ Error desasignando repartidor:', error);
      toast({
        title: "Error",
        description: "No se pudo desasignar el repartidor de la ruta",
        variant: "destructive"
      });
    }
  };

  const deleteRoute = async (routeId: string) => {
    setBorrarRuta(routeId);
  };

  const confirmarBorrarRuta = async () => {
    if (!borrarRuta) return;
    const routeId = borrarRuta;
    setBorrarRuta(null);
    try {
      const response = await routesService.deleteRoute(parseInt(routeId));
      
      if (response.success) {
        toast({
          title: "Ruta eliminada",
          description: "La ruta ha sido eliminada exitosamente",
        });
        loadRouteData(); // Recargar datos
      }
    } catch (error) {
      console.error('Error eliminando ruta:', error);
      toast({
        title: "Error",
        description: "No se pudo eliminar la ruta",
        variant: "destructive"
      });
    }
  };

  const createManualRoute = async () => {
    if (!selectedCity || !selectedDate) {
      toast({
        title: "Planeación",
        description: "Primero selecciona la ciudad y la fecha.",
        variant: "destructive"
      });
      return;
    }

    if (availableOrders.length === 0) {
      toast({
        title: "Error",
        description: "No hay pedidos disponibles. Debe haber al menos un pedido para crear una ruta.",
        variant: "destructive"
      });
      return;
    }

    try {
      const response = await routesService.createRoute({
        nombre_ruta: siguienteNombre(routes.map((route) => route.nombre_ruta), selectedDate),
        fecha_ruta: selectedDate,
        fkid_ciudad: parseInt(selectedCity),
        estado: "planificada",
        notas: "Ruta creada manualmente. El repartidor se asigna en la tarjeta de la ruta."
      });
      
      if (response.success) {
        toast({
          title: "Ruta creada",
          description: "La ruta ha sido creada exitosamente",
        });
        const nuevaId = Number(response.data?.id);
        await loadRouteData();
        if (Number.isFinite(nuevaId)) setFocusRutaId(nuevaId);
      }
    } catch (error) {
      console.error('Error creando ruta:', error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "No se pudo crear la ruta",
        variant: "destructive"
      });
    }
  };

  const moverParada = async (pedidoId: number, routeId: number, direccion: "subir" | "bajar") => {
    const route = routes.find((item) => item.id === routeId);
    const orden = [...(route?.pedidos || [])].sort((a, b) => (Number(a.orden_entrega) || 0) - (Number(b.orden_entrega) || 0));
    const i = orden.findIndex((item) => item.fkid_pedido === pedidoId);
    const j = direccion === "subir" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= orden.length) return;
    const elA = paradaRefs.current.get(orden[i].id);
    const elB = paradaRefs.current.get(orden[j].id);
    const a0 = elA?.getBoundingClientRect();
    const b0 = elB?.getBoundingClientRect();
    const ordenA = orden[i].orden_entrega;
    const ordenB = orden[j].orden_entrega;
    setRoutes((prev) => prev.map((item) => {
      if (item.id !== routeId) return item;
      return {
        ...item,
        pedidos: (item.pedidos || []).map((parada) => {
          if (parada.id === orden[i].id) return { ...parada, orden_entrega: ordenB };
          if (parada.id === orden[j].id) return { ...parada, orden_entrega: ordenA };
          return parada;
        }),
      };
    }));
    requestAnimationFrame(() => {
      const play = (el: HTMLDivElement | undefined, from: DOMRect | undefined) => {
        if (!el || !from) return;
        const to = el.getBoundingClientRect();
        el.style.transition = "none";
        el.style.transform = `translateY(${from.top - to.top}px)`;
        requestAnimationFrame(() => {
          el.style.transition = "transform 200ms ease";
          el.style.transform = "";
        });
      };
      play(elA, a0);
      play(elB, b0);
    });
    try {
      const response = await routesService.moverParada(routeId, pedidoId, direccion);
      if (!response.success) loadRouteDataSilently();
    } catch (error) {
      console.error("Error moviendo parada:", error);
      loadRouteDataSilently();
      toast({
        title: "Error",
        description: "No se pudo cambiar el orden",
        variant: "destructive",
      });
    }
  };

  const addOrderToRoute = async (orderId: number, routeId: string, showToast: boolean = false) => {
    try {
      const order = availableOrders.find(o => o.id === orderId);
    if (!order) return;

      // Calcular el siguiente orden basado en los pedidos ya asignados a la ruta
      const route = routes.find(r => r.id.toString() === routeId);
      const maxOrder = route?.pedidos?.length
        ? Math.max(...route.pedidos.map(p => Number(p.orden_entrega) || 0))
        : 0;
      const nextOrder = maxOrder + 1;

      const punto = puntoPedido(order);
      const response = await routesService.assignOrdersToRoute(parseInt(routeId), {
        pedidos: [{
          fkid_pedido: orderId,
          orden_entrega: nextOrder,
          ...(punto || {}),
          link_ubicacion: punto ? `https://maps.google.com/?q=${punto.lat},${punto.lng}` : undefined,
          notas_entrega: "Asignado desde planeación de rutas"
        }]
      });
      
      if (response.success) {
        if (showToast) {
          toast({
            title: "Pedido asignado",
            description: "El pedido ha sido asignado a la ruta exitosamente",
          });
        }
        // Recargar datos en background sin mostrar loading
        loadRouteDataSilently();
      }
    } catch (error) {
      console.error('Error asignando pedido:', error);
      toast({
        title: "Error",
        description: "No se pudo asignar el pedido a la ruta",
        variant: "destructive"
      });
    }
  };

  const removeOrderFromRoute = async (orderId: number, routeId: string, showToast: boolean = false) => {
    try {
      console.log('🔍 Intentando desasignar pedido:', { orderId, routeId });
      
      // Buscar el pedido en la ruta para obtener su ID de relación
      const route = routes.find(r => r.id.toString() === routeId);
      if (!route || !route.pedidos) {
        console.log('❌ Ruta no encontrada o sin pedidos:', { routeId, route });
        return;
      }

      const routeOrder = route.pedidos.find(p => p.fkid_pedido === orderId);
      if (!routeOrder) {
        console.log('❌ Pedido no encontrado en la ruta:', { orderId, routeId });
        if (showToast) {
          toast({
            title: "Error",
            description: `Pedido ID ${orderId} no encontrado en la ruta ${routeId}`,
            variant: "destructive"
          });
        }
        return;
      }

      console.log('✅ Pedido encontrado en ruta:', { 
        routeOrderId: routeOrder.id, 
        fkid_pedido: routeOrder.fkid_pedido,
        orden_entrega: routeOrder.orden_entrega
      });

      // Usar el endpoint real para desasignar el pedido
      console.log('🚀 Llamando al endpoint:', {
        rutaId: parseInt(routeId),
        pedidoId: orderId,
        endpoint: `DELETE /api/rutas/${parseInt(routeId)}/pedidos/${orderId}`
      });
      
      const response = await routesService.removeOrderFromRoute(parseInt(routeId), orderId);
      
      console.log('📡 Respuesta del backend:', response);
      
      if (response.success) {
        if (showToast) {
          toast({
            title: "Pedido desasignado",
            description: "El pedido ha sido removido de la ruta exitosamente",
          });
        }
        // Recargar datos en background sin mostrar loading
        loadRouteDataSilently();
      } else {
        toast({
          title: "Error",
          description: response.message || "No se pudo desasignar el pedido",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('❌ Error desasignando pedido:', error);
      toast({
        title: "Error",
        description: "No se pudo desasignar el pedido de la ruta",
        variant: "destructive"
      });
    }
  };

  // Funciones para drag and drop
  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    setActiveId(active.id as string);
    setDraggedItem(active.data.current);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    
    if (!over) {
      setActiveId(null);
      setDraggedItem(null);
      return;
    }

    const activeData = active.data.current;
    const overData = over.data.current;

    // Si se arrastra un pedido (desde pedidos sin asignar)
    if (activeData?.type === 'order') {
      const order = activeData.order;
      
      // Si se suelta en una ruta
      if (over.id.toString().startsWith('route-')) {
        const routeId = over.id.toString().replace('route-', '');
        await addOrderToRoute(order.id, routeId, false); // Sin toast
      }
      // Si se suelta en la zona de pedidos sin asignar
      else if (over.id === 'unassigned-orders') {
        // No hacer nada, el pedido ya está en la zona correcta
      }
    }

    // Si se arrastra un pedido asignado (desde dentro de una ruta)
    if (activeData?.type === 'assigned-order') {
      const order = activeData.order;
      const routeOrder = activeData.routeOrder;
      
      console.log('🚚 Arrastrando pedido asignado:', { 
        orderId: order.id, 
        routeOrderId: routeOrder.id,
        fkid_pedido: routeOrder.fkid_pedido,
        fkid_ruta: routeOrder.fkid_ruta
      });
      
      // Si se suelta en la zona de pedidos sin asignar
      if (over.id === 'unassigned-orders') {
        console.log('🎯 Soltando en zona de pedidos sin asignar');
        // Usar directamente el ID de la ruta del routeOrder
        await removeOrderFromRoute(order.id, routeOrder.fkid_ruta.toString(), false); // Sin toast
      }
      // Si se suelta en otra ruta
      else if (over.id.toString().startsWith('route-')) {
        const newRouteId = over.id.toString().replace('route-', '');
        console.log('🎯 Soltando en nueva ruta:', { newRouteId });
        
        // Primero desasignar de la ruta actual usando el ID correcto
        await removeOrderFromRoute(order.id, routeOrder.fkid_ruta.toString(), false); // Sin toast
        
        // Luego asignar a la nueva ruta
        await addOrderToRoute(order.id, newRouteId, false); // Sin toast
      }
    }

    // Si se arrastra un repartidor
    if (activeData?.type === 'driver') {
      const driver = activeData.driver;
      
      // Si se suelta en una ruta
      if (over.id.toString().startsWith('route-')) {
        const routeId = over.id.toString().replace('route-', '');
        await assignDriverToRoute(routeId, driver.id, false); // Sin toast
      }
    }

    setActiveId(null);
    setDraggedItem(null);
  };

  const handleDragOver = (event: DragOverEvent) => {
    // Aquí puedes agregar lógica adicional si necesitas feedback visual durante el drag
  };

  const getRouteStats = (routeOrders: any[]) => {
    const totalValue = routeOrders.reduce((sum, order) => sum + order.total, 0);
    const totalOrders = routeOrders.length;
    return { totalValue, totalOrders };
  };

  const toggleRouteExpanded = (routeId: number) => {
    setCollapsedRoutes(prev => {
      const next = new Set(prev);
      if (next.has(routeId)) next.delete(routeId);
      else next.add(routeId);
      return next;
    });
  };

  const guardarRuta = async (routeId: number) => {
    const route = routes.find((item) => item.id === routeId);
    if (!route) return;
    setGuardandoRuta(routeId);
    try {
      await routesService.updateRoute(routeId, {
        nombre_ruta: route.nombre_ruta,
        ...(route.repartidor ? { fkid_repartidor: route.repartidor.id } : {}),
        estado: route.estado,
        ...(route.notas ? { notas: route.notas } : {}),
      });
      try {
        const res = await routesService.getRouteById(routeId);
        if (res.success && res.data) {
          setRoutes((prev) => prev.map((item) => (item.id === routeId ? res.data : item)));
        }
      } catch {
        // El PUT ya guardó; el detalle se recarga al volver a entrar.
      }
      toast({ title: "Ruta guardada", description: route.nombre_ruta });
    } catch (error) {
      console.error("Error guardando ruta:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "No se pudo guardar esta ruta",
        variant: "destructive",
      });
    } finally {
      setGuardandoRuta(null);
    }
  };

  const downloadRoutePDF = (route: Route) => {
    descargarHoja(hojaDesdeRuta(route), "salida");
  };

  return (
    <>
    <DndContext
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={handleDragOver}
    >
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Planeación Inteligente de Rutas</h1>
          <p className="text-muted-foreground">
            Organiza pedidos automáticamente con IA o manualmente por rutas y asigna repartidores
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="text-xs text-muted-foreground">El repartidor se asigna en la tarjeta de la ruta.</p>
          <div className="flex gap-2">
          {canCreate('routes') && (
            <Button 
              onClick={createManualRoute} 
              variant="outline" 
              className="gap-2 bg-background"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
            <Plus className="h-4 w-4" />
              )}
            Nueva Ruta Manual
          </Button>
          )}
          <Button
            className="gap-2"
            onClick={() => document.getElementById("optimizacion-rutas")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            Ruta inteligente
          </Button>
          </div>
        </div>
      </div>

      <FlujoPasos
        className="rounded-lg bg-muted p-4"
        pasos={[
          { titulo: "Ciudad y fecha", texto: "Arriba eliges el día y la ciudad. La tabla de abajo solo muestra ese corte." },
          { titulo: "Crear la ruta", texto: "Pulsa Nueva ruta manual. La ruta se crea sin repartidor." },
          { titulo: "Meter pedidos", texto: "Pulsa Asignar en el pedido, o Agregar pedidos en el detalle de la ruta. También puedes arrastrarlo." },
          { titulo: "Asignar al repartidor", texto: "En la tarjeta de la ruta elige el repartidor, o arrástralo sobre la ruta." },
        ]}
      />

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Filtros de Planeación
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="city">Ciudad</Label>
              <Select value={selectedCity} onValueChange={setSelectedCity}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar ciudad" />
                </SelectTrigger>
                <SelectContent>
                  {cities.map(city => (
                    <SelectItem key={city.id} value={city.id.toString()}>{city.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="date">Fecha de Entrega</Label>
              <DateField id="date" value={selectedDate} onChange={setSelectedDate} />
            </div>
            <div className="flex items-end gap-6 text-sm">
              <div><span className="block text-lg font-semibold text-primary">{availableOrders.length}</span><span className="text-muted-foreground">pedidos disponibles</span></div>
              <div><span className="block text-lg font-semibold text-primary">{routes.length}</span><span className="text-muted-foreground">rutas creadas</span></div>
              {stats ? <div><span className="block text-lg font-semibold text-primary">{stats.total_pedidos}</span><span className="text-muted-foreground">total pedidos</span></div> : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Mapa de Mapbox desactivado */}

      <div id="optimizacion-rutas" className="mt-6 scroll-mt-6">
      {selectedCity && availableOrders.length > 0 ? (
          <AIRouteOptimizer
            orders={availableOrders.map(order => {
              // Priorizar ciudad del pedido, luego del cliente, luego del array cities
              const cityInfo = order.ciudad 
                || order.cliente?.ciudad 
                || cities.find(c => c.id === order.fkid_ciudad);
              
              return {
              id: order.id,
                orderNumber: order.numero_pedido || `PED-${order.id}`,
              customer: order.cliente?.nombre_completo || 'Cliente',
              phone: order.cliente?.telefono || '',
                address: order.direccion_entrega || 'Dirección no disponible',
                city: cityInfo?.nombre || 'Ciudad',
                estado: cityInfo?.departamento || '', // Estado/departamento para geocodificación
                ciudad: cityInfo?.nombre || '', // Nombre de la ciudad para geocodificación
              zone: 'Zona',
              products: 'Productos',
              total: order.total,
              horario: order.horario_preferente,
                geocode_precision: order.geocode_precision,
                coordenadas_verificadas: Boolean(order.coordenadas_verificadas),
                coordinates: (() => {
                  const latPedido = Number(order.lat);
                  const lngPedido = Number(order.lng);
                  if (Number.isFinite(latPedido) && Number.isFinite(lngPedido) && latPedido && lngPedido) {
                    return { lat: latPedido, lng: lngPedido };
                  }
                  const pin = String(order.notas || "").match(/^pin:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
                  if (pin) return { lat: Number(pin[1]), lng: Number(pin[2]) };
                  const lat = Number(order.cliente?.lat);
                  const lng = Number(order.cliente?.lng);
                  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : { lat: 0, lng: 0 };
                })(),
              route: null,
              driver: null
              };
            })}
            city={cities.find(c => c.id.toString() === selectedCity)?.nombre || selectedCity}
            cityInfo={cities.find(c => c.id.toString() === selectedCity) ? {
              id: cities.find(c => c.id.toString() === selectedCity)!.id,
              nombre: cities.find(c => c.id.toString() === selectedCity)!.nombre,
              departamento: cities.find(c => c.id.toString() === selectedCity)!.departamento,
              direccion_operaciones: cities.find(c => c.id.toString() === selectedCity)!.direccion_operaciones,
              entregas_por_horario: cities.find(c => c.id.toString() === selectedCity)!.entregas_por_horario,
              prioridad_ruta: cities.find(c => c.id.toString() === selectedCity)!.prioridad_ruta,
            } : undefined}
            date={selectedDate}
            driversAvailable={drivers.length}
            drivers={drivers.map((driver) => ({ id: driver.id, nombre_completo: driver.nombre_completo }))}
            onRoutesGenerated={async (newRoutes, opts) => {
              try {
                setLoading(true);
                const chosen = opts?.driverId ? drivers.find((driver) => driver.id === opts.driverId) : null;

                // Crear una ruta para cada grupo optimizado
                const routeEntries = Object.entries(newRoutes);
                let routesCreated = 0;
                let routesWithOrders = 0;
                let totalOrdersAssigned = 0;
                const nombres = routes.map((route) => route.nombre_ruta);
                let primeraNueva: number | null = null;
                
                for (const [routeId, orders] of routeEntries) {
                  if (orders.length === 0) continue;
                  
                  try {
                    const nombre = siguienteNombre(nombres, selectedDate);
                    nombres.push(nombre);
                    const routeResponse = await routesService.createRoute({
                      nombre_ruta: nombre,
                      fecha_ruta: selectedDate,
                      fkid_ciudad: parseInt(selectedCity),
                      ...(chosen ? { fkid_repartidor: chosen.id } : {}),
                      estado: "planificada",
                      notas: `Ruta optimizada con IA - ${orders.length} pedidos`
                    });
                    
                    // La respuesta del backend devuelve data.id directamente (el objeto ruta completo)
                    if (routeResponse.success && routeResponse.data?.id) {
                      routesCreated++;
                      const routeIdNum = parseInt(routeResponse.data.id.toString());
                      if (primeraNueva == null) primeraNueva = routeIdNum;
                      console.log(`[DEBUG] ✅ Ruta creada con ID: ${routeIdNum}`);
                      console.log(`[DEBUG] Estructura completa de respuesta:`, JSON.stringify(routeResponse, null, 2));
                      
                      // Esperar un momento para asegurar que la ruta esté completamente creada
                      await new Promise(resolve => setTimeout(resolve, 100));
                      
                      // Asignar pedidos en el orden optimizado
                      const pedidosToAssign = orders.map((order, index) => {
                        // Obtener coordenadas del pedido original desde availableOrders
                        const originalOrder = availableOrders.find(o => o.id === order.id);
                        const pin = String(originalOrder?.notas || "").match(/^pin:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
                        const lat = pin ? Number(pin[1]) : Number(originalOrder?.cliente?.lat ?? order.coordinates?.lat);
                        const lng = pin ? Number(pin[2]) : Number(originalOrder?.cliente?.lng ?? order.coordinates?.lng);
                        
                        const pedidoData: any = {
                          fkid_pedido: typeof order.id === 'string' ? parseInt(order.id) : order.id,
                          orden_entrega: index + 1
                        };
                        
                        if (Number.isFinite(lat) && lat !== 0) pedidoData.lat = lat;
                        if (Number.isFinite(lng) && lng !== 0) pedidoData.lng = lng;
                        
                        // Solo agregar link si hay coordenadas válidas
                        if (lat && lng && lat !== 0 && lng !== 0) {
                          pedidoData.link_ubicacion = `https://maps.google.com/?q=${lat},${lng}`;
                        }
                        
                        pedidoData.notas_entrega = `Orden optimizado: ${index + 1}`;
                        
                        return pedidoData;
                      });
                      
                      console.log(`[DEBUG] 📦 Preparando asignar ${pedidosToAssign.length} pedidos a ruta ${routeIdNum}`);
                      console.log(`[DEBUG] Datos de pedidos:`, JSON.stringify(pedidosToAssign, null, 2));
                      
                      // Asignar pedidos a la ruta
                      try {
                        const assignResponse = await routesService.assignOrdersToRoute(routeIdNum, {
                          pedidos: pedidosToAssign,
                          prioridad: opts?.prioridad,
                          cierre: opts?.cierre,
                        });
                        
                        console.log(`[DEBUG] 📥 Respuesta del servidor:`, JSON.stringify(assignResponse, null, 2));
                        
                        if (assignResponse && assignResponse.success) {
                          routesWithOrders++;
                          totalOrdersAssigned += assignResponse.data?.pedidos_asignados || pedidosToAssign.length;
                          console.log(`✅ ✅ ✅ Pedidos asignados exitosamente a ruta ${routeIdNum}`);
                          console.log(`   - Pedidos asignados: ${assignResponse.data?.pedidos_asignados || pedidosToAssign.length}`);
                          console.log(`   - Total en ruta: ${assignResponse.data?.total_pedidos_ruta || 0}`);
                          console.log(`   - Pedidos en respuesta: ${assignResponse.data?.pedidos?.length || 0}`);
                        } else {
                          console.error(`❌ Error en respuesta de asignación:`, assignResponse);
                          const errorDetails = assignResponse?.errors || assignResponse?.message || 'Error desconocido';
                          toast({
                            title: "Error",
                            description: `No se pudieron asignar los pedidos a la ruta ${routeId}: ${typeof errorDetails === 'string' ? errorDetails : JSON.stringify(errorDetails)}`,
                            variant: "destructive"
                          });
                        }
                      } catch (assignError: any) {
                        console.error(`❌ ❌ ❌ EXCEPCIÓN al asignar pedidos:`, assignError);
                        console.error(`[DEBUG] Detalles del error:`, {
                          message: assignError?.message,
                          response: assignError?.response?.data,
                          status: assignError?.response?.status,
                          statusText: assignError?.response?.statusText
                        });
                        
                        let errorMessage = 'Error desconocido';
                        if (assignError?.response?.data) {
                          if (assignError.response.data.errors && Array.isArray(assignError.response.data.errors)) {
                            errorMessage = assignError.response.data.errors.map((e: any) => e.msg || e.message).join(', ');
                          } else if (assignError.response.data.message) {
                            errorMessage = assignError.response.data.message;
                          }
                        } else if (assignError?.message) {
                          errorMessage = assignError.message;
                        }
                          
                        toast({
                          title: "Error",
                          description: `Error al asignar pedidos a la ruta ${routeId}: ${errorMessage}`,
                          variant: "destructive"
                        });
                      }
                    } else {
                      console.error(`❌ Error creando ruta ${routeId}:`, routeResponse);
                      toast({
                        title: "Error",
                        description: `No se pudo crear la ruta ${routeId}: ${routeResponse.message || 'Error desconocido'}`,
                        variant: "destructive"
                      });
                    }
                  } catch (routeError: any) {
                    console.error(`Error procesando ruta ${routeId}:`, routeError);
                    const errorMessage = routeError?.response?.data?.message || routeError?.message || 'Error desconocido';
                    toast({
                      title: "Error",
                      description: `Error al crear la ruta ${routeId}: ${errorMessage}`,
                      variant: "destructive"
                    });
                  }
                }
                
                // Mostrar resumen
                if (routesCreated > 0) {
                  toast({
                    title: "Rutas optimizadas creadas",
                    description: chosen
                      ? `Se crearon ${routesCreated} ruta(s) y se asignaron ${totalOrdersAssigned} pedido(s) a ${chosen.nombre_completo}`
                      : `Se crearon ${routesCreated} ruta(s) con ${totalOrdersAssigned} pedido(s). Elige el repartidor en la tarjeta de cada ruta.`,
                  });
                } else {
                  toast({
                    title: "Error",
                    description: "No se pudieron crear las rutas optimizadas",
                    variant: "destructive"
                  });
                }
                
                await loadRouteData();
                if (primeraNueva != null) setFocusRutaId(primeraNueva);
              } catch (error) {
                console.error('Error creando rutas optimizadas:', error);
                toast({
                  title: "Error",
                  description: "No se pudieron crear todas las rutas optimizadas",
                  variant: "destructive"
                });
              } finally {
                setLoading(false);
              }
            }}
          />
      ) : (
        <p className="text-sm text-muted-foreground">Elige ciudad y fecha con pedidos disponibles para usar la ruta inteligente.</p>
      )}
      </div>

      <div id="rutas-creadas" className="grid scroll-mt-6 items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_340px]">
      {/* Listado de Rutas Planificadas */}
      {routes.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Navigation className="h-5 w-5 text-primary" />
              Rutas creadas (0)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="py-8 text-center text-sm text-muted-foreground">No hay rutas para esta fecha. Créala con Nueva ruta manual.</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Navigation className="h-5 w-5 text-primary" />
              Rutas creadas ({routes.length})
            </CardTitle>
            <CardDescription>
              Los cambios se guardan al momento. Guardar ruta confirma esa ruta.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {routes.map((route) => (
                <DropZone key={route.id} id={`route-${route.id}`}>
                <div id={`ruta-${route.id}`} className="scroll-mt-6 space-y-4 rounded-lg border p-4">
                  {/* Información de la Ruta */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground">{route.nombre_ruta}</Badge>
                        <Badge className={claseEstadoRuta(route.estado)}>
                          {route.estado === 'planificada' ? 'Planificada' :
                           route.estado === 'en_progreso' ? 'En progreso' :
                           route.estado === 'completada' ? 'Completada' : 'Cancelada'}
                        </Badge>
                      </div>
                      <Button
                        size="sm"
                        className="ml-auto gap-2"
                        disabled={guardandoRuta === route.id}
                        onClick={() => void guardarRuta(route.id)}
                      >
                        {guardandoRuta === route.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Guardar ruta
                      </Button>
                    </div>
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <Select value={route.repartidor ? String(route.repartidor.id) : undefined} onValueChange={(value) => void assignDriverToRoute(String(route.id), Number(value), true)}>
                          <SelectTrigger className="h-9 w-56"><SelectValue placeholder="Elige un repartidor" /></SelectTrigger>
                          <SelectContent>
                            {(route.repartidor && !drivers.some((driver) => driver.id === route.repartidor?.id) ? [route.repartidor, ...drivers] : drivers).map((driver) => (
                              <SelectItem key={driver.id} value={String(driver.id)}>{driver.nombre_completo}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="flex items-center gap-2">
                          <Button size="sm" className="gap-2" onClick={() => setRutaModal(route.id)}>
                            <Plus className="h-4 w-4" />
                            Agregar pedidos
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => downloadRoutePDF(route)}>
                            <Download className="h-4 w-4" /> Hoja de salida
                          </Button>
                          {canDelete("routes") && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button variant="outline" size="icon" className="text-destructive" onClick={() => void deleteRoute(String(route.id))} aria-label="Eliminar ruta">
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Eliminar ruta</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </div>
                      <Button variant="outline" size="sm" className="gap-2" onClick={() => irAlMapa(route.id)}>
                        <MapPin className="h-4 w-4" />
                        Ver mapa
                      </Button>
                    </div>
                    <p className={collapsedRoutes.has(route.id) ? "text-lg font-semibold text-foreground" : "text-sm text-muted-foreground"}>
                      <MapPin className="mr-1 inline h-4 w-4" />
                      {textoCupo(route.pedidos?.length || route.total_pedidos || 0)}
                      {(route.pedidos?.length || route.total_pedidos || 0) >= MAX_PARADAS_DIA ? " · Saturado" : ""}
                    </p>
                  </div>

                  {/* Listado de Pedidos/Entregas agrupados por fecha de envío estimada */}
                  {route.pedidos && route.pedidos.length > 0 ? (
                    <Collapsible
                      open={!collapsedRoutes.has(route.id)}
                      onOpenChange={() => toggleRouteExpanded(route.id)}
                    >
                      <CollapsibleTrigger asChild>
                        <Button
                          variant="ghost"
                          className="w-full justify-between p-3 h-auto"
                        >
                          <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">
                            Direcciones a Entregar ({route.pedidos.length})
                          </h4>
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${
                              collapsedRoutes.has(route.id) ? '' : 'transform rotate-180'
                            }`}
                          />
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div className="space-y-4 pt-2">
                          {(() => {
                            // Agrupar pedidos por fecha de envío estimada
                            const pedidosAgrupados = route.pedidos.reduce((acc, routeOrder) => {
                              const fechaEstimada = routeOrder.pedido?.fecha_entrega_estimada 
                                ? new Date(routeOrder.pedido.fecha_entrega_estimada).toLocaleDateString('es-ES', {
                                    weekday: 'long',
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                  })
                                : 'Sin fecha estimada';
                              
                              if (!acc[fechaEstimada]) {
                                acc[fechaEstimada] = [];
                              }
                              acc[fechaEstimada].push(routeOrder);
                              return acc;
                            }, {} as { [key: string]: typeof route.pedidos });

                            // Ordenar las fechas
                            const fechasOrdenadas = Object.keys(pedidosAgrupados).sort((a, b) => {
                              if (a === 'Sin fecha estimada') return 1;
                              if (b === 'Sin fecha estimada') return -1;
                              return a.localeCompare(b);
                            });

                            return (
                              <>
                                {fechasOrdenadas.map((fechaEstimada) => (
                              <div key={fechaEstimada} className="space-y-3">
                                {/* Encabezado de fecha de envío estimada */}
                                <div className="flex items-center gap-2 pb-2 border-b">
                                  <Calendar className="h-4 w-4 text-primary" />
                                  <h5 className="font-semibold text-sm text-foreground">
                                    Fecha de Envío Estimada: {fechaEstimada}
                                  </h5>
                                  <Badge variant="outline" className="ml-auto">
                                    {pedidosAgrupados[fechaEstimada].length} {pedidosAgrupados[fechaEstimada].length === 1 ? 'pedido' : 'pedidos'}
                                  </Badge>
                                </div>
                                
                                {/* Detalle de pedidos para esta fecha */}
                                <div className="space-y-2 pl-4">
                                  {pedidosAgrupados[fechaEstimada]
                                    .sort((a, b) => (a.orden_entrega || 0) - (b.orden_entrega || 0))
                                    .map((routeOrder, index) => {
                              const ordenRuta = [...(route.pedidos || [])].sort((a, b) => (a.orden_entrega || 0) - (b.orden_entrega || 0));
                              const posicion = ordenRuta.findIndex((item) => item.id === routeOrder.id);
                              const pedido = routeOrder.pedido;
                              const nLineas = (pedido?.productos?.length || 0) + (pedido?.paquetes?.length || 0);
                              const resumen = [
                                ...(pedido?.productos || []).map((linea: { producto?: { nombre?: string }; cantidad?: number }) => `${linea.producto?.nombre || "Producto"} x${linea.cantidad}`),
                                ...(pedido?.paquetes || []).map((linea: { paquete?: { nombre?: string }; cantidad?: number }) => `${linea.paquete?.nombre || "Paquete"} x${linea.cantidad}`),
                              ].join(" · ");
                              const telefono = pedido?.telefono_referencia || pedido?.cliente?.telefono || "";
                              const abierto = expandedOrderDetails.has(routeOrder.id);
                              return (
                              <div
                                key={routeOrder.id}
                                ref={(el) => {
                                  if (el) paradaRefs.current.set(routeOrder.id, el);
                                  else paradaRefs.current.delete(routeOrder.id);
                                }}
                                className="flex items-center gap-2"
                              >
                                <div className="flex w-8 shrink-0 flex-col items-center gap-1">
                                  <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg border-primary/30 bg-primary/10 text-primary hover:bg-primary/20" aria-label="Subir" disabled={posicion <= 0} onClick={() => void moverParada(routeOrder.fkid_pedido, route.id, "subir")}>
                                    <ChevronUp className="h-4 w-4" />
                                  </Button>
                                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                                  {routeOrder.orden_entrega || index + 1}
                                  </div>
                                  <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg border-primary/30 bg-primary/10 text-primary hover:bg-primary/20" aria-label="Bajar" disabled={posicion < 0 || posicion >= ordenRuta.length - 1} onClick={() => void moverParada(routeOrder.fkid_pedido, route.id, "bajar")}>
                                    <ChevronDown className="h-4 w-4" />
                                  </Button>
                                </div>
                                <div className="min-w-0 flex-1 rounded-xl border bg-card p-4 shadow-sm">
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                      {pedido ? (
                                        <>
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-sm font-semibold">{pedido.numero_pedido}</span>
                                            <Badge className={`rounded-full px-2 py-0 text-[11px] font-medium ${claseEstadoEntrega(routeOrder.estado_entrega)}`}>{textoEstadoEntrega(routeOrder.estado_entrega)}</Badge>
                                          </div>
                                          <div className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
                                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                                            <span className="truncate">{pedido.direccion_entrega}</span>
                                          </div>
                                          {pedido.cliente && (
                                            <div className="mt-1 text-sm text-muted-foreground">Cliente: {pedido.cliente.nombre_completo}</div>
                                          )}
                                          {resumen && <div className="mt-1 text-sm font-semibold">{resumen}</div>}
                                        </>
                                      ) : (
                                        <div className="text-sm text-muted-foreground">Pedido {routeOrder.fkid_pedido}</div>
                                      )}
                                    </div>
                                    <div className="flex items-start gap-1">
                                      <div className="text-right">
                                        <div className="text-base font-semibold">{pesos(pedido?.total)}</div>
                                        <div className="text-xs text-muted-foreground">{nLineas} producto{nLineas === 1 ? "" : "s"}</div>
                                      </div>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <Button type="button" variant="outline" size="icon" className="h-9 w-9 text-destructive" aria-label="Quitar de la ruta" onClick={() => void removeOrderFromRoute(routeOrder.fkid_pedido, String(route.id), true)}>
                                            <X className="h-4 w-4" />
                                          </Button>
                                        </TooltipTrigger>
                                        <TooltipContent>Quitar de la ruta</TooltipContent>
                                      </Tooltip>
                                    </div>
                                  </div>

                                  {pedido && (
                                    <Collapsible
                                      open={abierto}
                                      onOpenChange={() => {
                                        setExpandedOrderDetails(prev => {
                                          const newSet = new Set(prev);
                                          if (newSet.has(routeOrder.id)) newSet.delete(routeOrder.id);
                                          else newSet.add(routeOrder.id);
                                          return newSet;
                                        });
                                      }}
                                    >
                                      <div className="mt-3 w-full border-t pt-3">
                                        <div className="flex w-full justify-end">
                                        <CollapsibleTrigger asChild>
                                          <Button variant="outline" size="sm" className="h-8 rounded-full border-primary px-3 text-xs text-primary hover:bg-primary/5">
                                            <User className="h-3.5 w-3.5" />
                                            Logística y cliente
                                            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} />
                                          </Button>
                                        </CollapsibleTrigger>
                                        </div>
                                      </div>
                                      <CollapsibleContent className="mt-3 space-y-4 rounded-xl bg-primary/5 p-4">
                                        {pedido.productos && pedido.productos.length > 0 && (
                                          <div className="rounded-lg border bg-background p-3">
                                            <div className="mb-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Productos ({pedido.productos.length})</div>
                                            <div className="space-y-3">
                                              {pedido.productos.map((producto: any) => (
                                                <div key={producto.id} className="flex items-start justify-between gap-3 border-l-2 border-primary pl-3">
                                                  <div className="min-w-0 flex-1">
                                                    <div className="text-sm font-semibold">{producto.producto?.nombre || "Producto"}</div>
                                                    {producto.producto?.descripcion && (
                                                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{producto.producto.descripcion}</p>
                                                    )}
                                                    {producto.notas_producto && (
                                                      <p className="mt-1 text-xs italic text-muted-foreground">{producto.notas_producto}</p>
                                                    )}
                                                  </div>
                                                  <div className="shrink-0 text-right text-xs text-muted-foreground">
                                                    <div>Cant: <span className="text-foreground">{producto.cantidad}</span></div>
                                                    <div className="mt-1">Precio: <span className="font-semibold text-foreground">{pesos(producto.precio_unidad)}</span></div>
                                                    {producto.descuento_producto > 0 && (
                                                      <div className="mt-1 font-medium text-emerald-700">-{producto.descuento_producto}%</div>
                                                    )}
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}

                                        {pedido.paquetes && pedido.paquetes.length > 0 && (
                                          <div className="rounded-lg border bg-background p-3">
                                            <div className="mb-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Paquetes ({pedido.paquetes.length})</div>
                                            <div className="space-y-3">
                                              {pedido.paquetes.map((paquete: any) => (
                                                <div key={paquete.id} className="flex items-start justify-between gap-3 border-l-2 border-primary pl-3">
                                                  <div className="min-w-0 flex-1">
                                                    <div className="text-sm font-semibold">{paquete.paquete?.nombre || "Paquete"}</div>
                                                    {paquete.paquete?.descripcion && (
                                                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{paquete.paquete.descripcion}</p>
                                                    )}
                                                    {paquete.notas_paquete && (
                                                      <p className="mt-1 text-xs italic text-muted-foreground">{paquete.notas_paquete}</p>
                                                    )}
                                                  </div>
                                                  <div className="shrink-0 text-right text-xs text-muted-foreground">
                                                    <div>Cant: <span className="text-foreground">{paquete.cantidad}</span></div>
                                                    <div className="mt-1">Precio: <span className="font-semibold text-foreground">{pesos(paquete.precio_unidad || paquete.paquete?.precio_final)}</span></div>
                                                    {paquete.descuento_paquete > 0 && (
                                                      <div className="mt-1 font-medium text-emerald-700">-{paquete.descuento_paquete}%</div>
                                                    )}
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}

                                        {nLineas === 0 && (
                                          <p className="text-center text-xs text-muted-foreground">Este pedido no tiene productos ni paquetes.</p>
                                        )}

                                        <div className="grid gap-4 sm:grid-cols-2">
                                          <div>
                                            <div className="text-xs text-muted-foreground">Dirección completa</div>
                                            <p className="mt-1 text-sm font-medium">{pedido.direccion_entrega}</p>
                                            {pedido.notas && <p className="mt-2 text-xs text-muted-foreground">Notas del pedido: {pedido.notas}</p>}
                                          </div>
                                          <div className="space-y-3">
                                            {pedido.metodo_pago && (
                                              <div>
                                                <div className="text-xs text-muted-foreground">Método de pago</div>
                                                <p className="mt-1 text-sm font-semibold capitalize">{pedido.metodo_pago.replace(/_/g, " ")}</p>
                                              </div>
                                            )}
                                            {telefono && (
                                              <div>
                                                <div className="text-xs text-muted-foreground">Teléfono de referencia</div>
                                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                                  <span className="text-sm font-medium">{telefono}</span>
                                                  <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => { void navigator.clipboard.writeText(telefono); toast({ title: "Teléfono copiado" }); }}>
                                                    Copiar
                                                  </Button>
                                                  <Button variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
                                                    <a href={`tel:${telefono}`}>Llamar</a>
                                                  </Button>
                                                </div>
                                              </div>
                                            )}
                                            {pedido.email_referencia && (
                                              <div>
                                                <div className="text-xs text-muted-foreground">Correo</div>
                                                <p className="mt-1 text-sm">{pedido.email_referencia}</p>
                                              </div>
                                            )}
                                          </div>
                                        </div>

                                        {(routeOrder.notas_entrega || routeOrder.link_ubicacion) && (
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            {routeOrder.notas_entrega ? (
                                              <div className="rounded-md border bg-background px-3 py-1.5 text-xs italic text-muted-foreground">
                                                Notas de entrega: <span className="not-italic text-foreground">{routeOrder.notas_entrega}</span>
                                              </div>
                                            ) : <span />}
                                            {routeOrder.link_ubicacion && (
                                              <Button size="sm" className="h-8 rounded-md" asChild>
                                                <a href={routeOrder.link_ubicacion} target="_blank" rel="noopener noreferrer">
                                                  <Navigation className="h-3.5 w-3.5" />
                                                  Ver en mapa
                                                </a>
                                              </Button>
                                            )}
                                          </div>
                                        )}
                                      </CollapsibleContent>
                                    </Collapsible>
                                  )}
                                </div>
                              </div>
                                    );
                                    })}
                                </div>
                              </div>
                                ))}
                              </>
                            );
                          })()}
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  ) : (
                    <div className="text-center text-muted-foreground py-4 border rounded-lg">
                      No hay pedidos asignados a esta ruta
                    </div>
                  )}

                  <div id={`mapa-ruta-${route.id}`} className="scroll-mt-24">
                    <MapaRutaPlaneada
                      ciudad={route.ciudad?.nombre || null}
                      bodegaDireccion={cities.find((city) => String(city.id) === selectedCity)?.direccion_operaciones || null}
                      paradas={paradasDeRuta(route.pedidos || [])}
                      polylineEncoded={route.polyline_encoded}
                      tiempoEstimado={Number(route.tiempo_estimado) || null}
                      distanciaEstimada={Number(route.distancia_estimada) || null}
                    />
                  </div>
                </div>
                </DropZone>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
      <div className="space-y-6 xl:sticky xl:top-4">
        <div className="flex h-full">
          <Card className="flex h-full w-full flex-col">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <MapPin className="h-5 w-5" />
                Pedidos Disponibles ({availableOrders.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="max-h-96 flex-1 space-y-3 overflow-y-auto">
              <DropZone id="unassigned-orders" className="min-h-[200px]">
                {loading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                      </div>
                ) : (
                  <div className="space-y-2">
                    {availableOrders.map(order => (
                      <DraggableOrderCard
                        key={order.id}
                        order={order}
                        onAssign={() => {
                          if (routes.length === 0) {
                            toast({ title: "Planeación", description: "Crea una ruta antes de asignar el pedido.", variant: "destructive" });
                            return;
                          }
                          setRutaModal(routes[0].id);
                        }}
                      />
                    ))}
                    {availableOrders.length === 0 && (
                      <div className="text-center text-muted-foreground py-8">
                        No hay pedidos disponibles
                  </div>
                    )}
                </div>
                )}
              </DropZone>
            </CardContent>
          </Card>
        </div>

        <div className="flex h-full">
          <Card className="flex h-full w-full flex-col">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Truck className="h-5 w-5" />
                Repartidores Disponibles
              </CardTitle>
            </CardHeader>
            <CardContent className="max-h-96 flex-1 space-y-3 overflow-y-auto">
              {loading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : (
                <div className="space-y-2">
              {drivers.map(driver => (
                    <DraggableDriverCard key={driver.id} driver={driver} />
                  ))}
                  {drivers.length === 0 && (
                    <div className="text-center text-muted-foreground py-8">
                      No hay repartidores disponibles
                    </div>
                  )}
                  </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      </div>

      </div>
      
      <AgregarPedidosRuta
        open={rutaModal != null}
        rutaNombre={routes.find((route) => route.id === rutaModal)?.nombre_ruta || ""}
        ciudad={cities.find((city) => String(city.id) === selectedCity)?.nombre || ""}
        orders={availableOrders}
        rutas={routes.map((route) => ({ id: route.id, nombre: route.nombre_ruta }))}
        rutaId={rutaModal || undefined}
        onRuta={setRutaModal}
        busy={asignando}
        onOpenChange={(open) => { if (!open) setRutaModal(null); }}
        onConfirm={(ids) => {
          const route = routes.find((item) => item.id === rutaModal);
          if (!route) return;
          setAsignando(true);
          const maximo = route.pedidos?.length ? Math.max(...route.pedidos.map((stop) => Number(stop.orden_entrega) || 0)) : 0;
          void routesService.assignOrdersToRoute(route.id, {
            pedidos: ids.map((id, index) => {
              const order = availableOrders.find((item) => item.id === id);
              const punto = puntoPedido(order);
              return {
                fkid_pedido: id,
                orden_entrega: maximo + index + 1,
                ...(punto || {}),
                notas_entrega: "Asignado desde planeación de rutas",
              };
            }),
          }).then(() => {
            toast({ title: "Pedidos agregados a la ruta" });
            setRutaModal(null);
            loadRouteDataSilently();
            window.setTimeout(() => irAlMapa(route.id), 80);
          }).catch((error) => {
            toast({ title: "Planeación", description: error instanceof Error ? error.message : "No se pudieron agregar", variant: "destructive" });
          }).finally(() => setAsignando(false));
        }}
      />
       <DragOverlay>
         {activeId && draggedItem ? (
           <div className="opacity-50">
             {draggedItem.type === 'order' && (
               <DraggableOrderCard order={draggedItem.order} />
             )}
             {draggedItem.type === 'assigned-order' && (
               <DraggableAssignedOrderCard routeOrder={draggedItem.routeOrder} />
             )}
             {draggedItem.type === 'driver' && (
               <DraggableDriverCard driver={draggedItem.driver} />
             )}
           </div>
         ) : null}
       </DragOverlay>
    </DndContext>
    <AlertDialog open={borrarRuta != null} onOpenChange={(open) => { if (!open) setBorrarRuta(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar esta ruta?</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => void confirmarBorrarRuta()}>Eliminar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
};

export default RouteManagement;