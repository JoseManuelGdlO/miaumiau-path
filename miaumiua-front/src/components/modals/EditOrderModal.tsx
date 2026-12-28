import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DateField } from "@/components/ui/date-field";
import { 
  Plus, 
  Trash2, 
  Package as PackageIcon,
  MapPin,
  User,
  Phone,
  Mail,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ordersService, Order, UpdateOrderData, VENTANAS_ENTREGA, fechaEntregaDia, ventanaDeHorario, type VentanaEntrega } from "@/services/ordersService";
import { clientesService, Cliente } from "@/services/clientesService";
import { citiesService, City } from "@/services/citiesService";
import { inventariosService, Inventario } from "@/services/inventariosService";
import { promotionsService, Promotion, montoDePromo, avisoPromo } from "@/services/promotionsService";
import ProductSelector from "@/components/ui/ProductSelector";
import PackageSelector from "@/components/ui/PackageSelector";
import PromotionSelector from "@/components/ui/PromotionSelector";
import ClienteSelector from "@/components/ui/ClienteSelector";
import { packagesService } from "@/services/packagesService";
import type { Package } from "@/services/packagesService";
import { AVISO_SIN_UBICAR, direccionConCp, pinDelFormulario } from "@/services/mapsService";
import { AddressPinField, type PinPedido } from "@/components/AddressPinField";
import { CamposDireccion } from "@/components/CamposDireccion";
import { PARTES_VACIAS, faltaDireccion, hayPartes, partesDe, type DireccionPartes } from "@/lib/direccionPedido";
import { ConfirmCloseDialog, useConfirmClose } from "@/components/ConfirmClose";

interface ProductFormData {
  id?: number;
  fkid_producto: number;
  cantidad: number;
  precio_unidad: number;
  descuento_producto: number;
  notas_producto: string;
  producto?: Inventario;
}

interface PackageFormData {
  id?: number;
  fkid_paquete: number;
  cantidad: number;
  precio_unidad: number;
  descuento_paquete: number;
  notas_paquete: string;
  paquete?: Package;
}

const STEPS = [
  { id: 1, title: "Cliente y entrega" },
  { id: 2, title: "Productos y paquetes" },
  { id: 3, title: "Pago y resumen" },
];

interface EditOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Order | null;
  onOrderUpdated: () => void;
}

const EditOrderModal = ({ open, onOpenChange, order, onOrderUpdated }: EditOrderModalProps) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null);
  const [cities, setCities] = useState<City[]>([]);
  const [products, setProducts] = useState<ProductFormData[]>([]);
  const [packages, setPackages] = useState<PackageFormData[]>([]);
  const [selectedPromotion, setSelectedPromotion] = useState<Promotion | null>(null);
  const [adicionales, setAdicionales] = useState<Array<{ concepto: string; costo: string }>>([]);

  const [formData, setFormData] = useState({
    fkid_cliente: "",
    telefono_referencia: "",
    email_referencia: "",
    fkid_ciudad: "",
    direccion_entrega: "",
    codigo_postal: "",
    fecha_entrega_estimada: "",
    ventana: "cualquiera" as VentanaEntrega,
    metodo_pago: "efectivo" as "efectivo" | "tarjeta" | "transferencia" | "pago_movil",
    notas: "",
    codigo_promocion: ""
  });
  const [baseline, setBaseline] = useState("");
  const [pinPedido, setPinPedido] = useState<PinPedido | null>(null);
  const [partes, setPartes] = useState<DireccionPartes>(PARTES_VACIAS);
  const [numeroAuto, setNumeroAuto] = useState(false);

  // Cargar datos iniciales
  useEffect(() => {
    if (open) {
      loadInitialData();
    }
  }, [open]);

  // Cargar datos del pedido cuando cambie
  useEffect(() => {
    if (order && open) {
      setStep(1);
      loadOrderData();
    } else if (!open) {
      setStep(1);
      // Limpiar estado cuando se cierra el modal
      setProducts([]);
      setPackages([]);
      setSelectedCliente(null);
      setSelectedPromotion(null);
      setAdicionales([]);
      setFormData({
        fkid_cliente: "",
        telefono_referencia: "",
        email_referencia: "",
        fkid_ciudad: "",
        direccion_entrega: "",
        codigo_postal: "",
        fecha_entrega_estimada: "",
        ventana: "cualquiera",
        metodo_pago: "efectivo",
        notas: "",
        codigo_promocion: ""
      });
      setPartes(PARTES_VACIAS);
    }
  }, [order, open]);

  const loadInitialData = async () => {
    try {
      const citiesResponse = await citiesService.getAllCities({ page: 1, limit: 100 });
      setCities(citiesResponse.data.cities || []);
    } catch (error) {
      console.error("Error loading initial data:", error);
      toast({
        title: "Error",
        description: "No se pudieron cargar los datos iniciales",
        variant: "destructive"
      });
    }
  };

  const loadOrderData = async () => {
    if (!order) return;

    // La ciudad puede venir como FK o solo dentro de la relación incluida.
    const ciudadId = order.fkid_ciudad ?? order.ciudad?.id;

    // Cargar datos del formulario
    const nextForm = {
      fkid_cliente: order.fkid_cliente != null ? String(order.fkid_cliente) : "",
      telefono_referencia: order.telefono_referencia || "",
      email_referencia: order.email_referencia || "",
      fkid_ciudad: ciudadId != null ? String(ciudadId) : "",
      direccion_entrega: order.direccion_entrega,
      codigo_postal: (order.direccion_entrega || "").match(/\b(\d{5})\b/)?.[1] || "",
      fecha_entrega_estimada: fechaEntregaDia(order.fecha_entrega_estimada),
      ventana: ventanaDeHorario(order.horario_preferente),
      metodo_pago: order.metodo_pago,
      notas: order.notas || "",
      codigo_promocion: order.codigo_promocion || ""
    };
    setFormData(nextForm);
    setPartes(partesDe(order.direccion_partes));
    setNumeroAuto(false);
    setAdicionales((order.adicionales || []).map((item) => ({ concepto: item.concepto, costo: String(item.costo) })));
    const lat = Number(order.lat);
    const lng = Number(order.lng);
    setPinPedido(Number.isFinite(lat) && Number.isFinite(lng) && lat && lng ? {
      lat,
      lng,
      place_id: order.place_id,
      geocode_precision: order.geocode_precision,
      coordenadas_verificadas: Boolean(order.coordenadas_verificadas),
    } : null);

    // Cargar cliente seleccionado
    if (order.fkid_cliente) {
      try {
        const clienteResponse = await clientesService.getClienteById(order.fkid_cliente);
        if (clienteResponse.success) {
          const cliente = clienteResponse.data.cliente;
          setSelectedCliente(cliente);
          if (cliente.telefono) {
            promotionsService.paraCliente(cliente.telefono).then((response) => {
              handlePromotionSelect(response.data?.promotion || null);
            }).catch(() => {});
          }
        }
      } catch (error) {
        console.error('Error al cargar cliente:', error);
      }
    }

    // Cargar productos del pedido
    let orderProducts: ProductFormData[] = [];
    if (order.productos && order.productos.length > 0) {
      orderProducts = order.productos.map(product => ({
        id: product.id,
        fkid_producto: product.fkid_producto,
        cantidad: product.cantidad,
        precio_unidad: product.precio_unidad,
        descuento_producto: product.descuento_producto || 0,
        notas_producto: product.notas_producto || "",
        producto: product.producto ? {
          id: product.producto.id,
          nombre: product.producto.nombre,
          descripcion: product.producto.descripcion || "",
          precio_venta: Number(product.precio_unidad) || 0,
          stock_inicial: 0,
          stock_maximo: 0,
          stock_minimo: 0,
          sku: "",
          costo_unitario: 0,
          fkid_categoria: 0,
          fkid_ciudad: 0,
          fkid_peso: 0,
          fkid_proveedor: 0,
          baja_logica: false,
          compra_minima: product.producto.compra_minima,
          envio_bajo_minimo: product.producto.envio_bajo_minimo,
          created_at: "",
          updated_at: ""
        } : undefined
      }));
      setProducts(orderProducts);
    } else {
      setProducts([]);
    }

    // Cargar paquetes del pedido
    let orderPackages: PackageFormData[] = [];
    if (order.paquetes && order.paquetes.length > 0) {
      orderPackages = order.paquetes.map(pkg => ({
        id: pkg.id,
        fkid_paquete: pkg.fkid_paquete,
        cantidad: pkg.cantidad,
        precio_unidad: pkg.precio_unidad,
        descuento_paquete: pkg.descuento_paquete || 0,
        notas_paquete: pkg.notas_paquete || "",
        paquete: pkg.paquete ? {
          id: pkg.paquete.id,
          nombre: pkg.paquete.nombre,
          descripcion: pkg.paquete.descripcion,
          precio: pkg.precio_unidad,
          precio_final: pkg.precio_unidad,
          descuento: pkg.descuento_paquete || 0,
          is_active: true,
          created_at: "",
          updated_at: "",
          productos: []
        } : undefined
      }));
      setPackages(orderPackages);
    } else {
      setPackages([]);
    }

    setSelectedPromotion(null);
    setBaseline(JSON.stringify({ form: nextForm, products: orderProducts, packages: orderPackages, partes: partesDe(order.direccion_partes) }));
  };

  const addProduct = () => {
    setProducts([...products, {
      fkid_producto: 0,
      cantidad: 1,
      precio_unidad: 0,
      descuento_producto: 0,
      notas_producto: "",
      producto: undefined
    }]);
  };

  const removeProduct = (index: number) => {
    const updatedProducts = products.filter((_, i) => i !== index);
    setProducts(updatedProducts);
  };

  const updateProduct = (index: number, field: keyof ProductFormData, value: any) => {
    const updatedProducts = [...products];
    updatedProducts[index] = { ...updatedProducts[index], [field]: value };
    setProducts(updatedProducts);
  };

  const addPackage = () => {
    setPackages([...packages, {
      fkid_paquete: 0,
      cantidad: 1,
      precio_unidad: 0,
      descuento_paquete: 0,
      notas_paquete: "",
      paquete: undefined
    }]);
  };

  const removePackage = (index: number) => {
    const updatedPackages = packages.filter((_, i) => i !== index);
    setPackages(updatedPackages);
  };

  const updatePackage = (index: number, field: keyof PackageFormData, value: any) => {
    const updatedPackages = [...packages];
    updatedPackages[index] = { ...updatedPackages[index], [field]: value };
    setPackages(updatedPackages);
  };

  const handlePackageSelect = (index: number, pkg: Package | null) => {
    const updatedPackages = [...packages];
    
    if (pkg) {
      updatedPackages[index] = {
        ...updatedPackages[index],
        fkid_paquete: pkg.id,
        precio_unidad: Number(pkg.precio_final || 0),
        paquete: pkg
      };
    } else {
      updatedPackages[index] = {
        ...updatedPackages[index],
        fkid_paquete: 0,
        precio_unidad: 0,
        paquete: undefined
      };
    }
    
    setPackages(updatedPackages);
  };

  const handleProductSelect = (index: number, product: Inventario | null) => {
    const updatedProducts = [...products];
    
    if (product) {
      updatedProducts[index] = {
        ...updatedProducts[index],
        fkid_producto: product.id,
        precio_unidad: Number(product.precio_venta || 0),
        cantidad: Number(product.compra_minima) > 0 ? Number(product.compra_minima) : 1,
        producto: product
      };
    } else {
      updatedProducts[index] = {
        ...updatedProducts[index],
        fkid_producto: 0,
        precio_unidad: 0,
        producto: undefined
      };
    }
    
    setProducts(updatedProducts);
  };

  const handlePromotionSelect = (promotion: Promotion | null) => {
    setSelectedPromotion(promotion);
    if (promotion) {
      setFormData(prev => ({
        ...prev,
        codigo_promocion: promotion.codigo
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        codigo_promocion: ""
      }));
    }
  };

  const handleClientChange = (cliente: Cliente | null) => {
    if (cliente) {
      setSelectedCliente(cliente);
      setFormData(prev => ({
        ...prev,
        fkid_cliente: cliente.id.toString(),
        telefono_referencia: cliente.telefono,
        email_referencia: cliente.email || "",
        fkid_ciudad: cliente.fkid_ciudad != null
          ? String(cliente.fkid_ciudad)
          : (cliente.ciudad?.id != null ? String(cliente.ciudad.id) : prev.fkid_ciudad),
        direccion_entrega: cliente.direccion_entrega || "",
        codigo_postal: (cliente.direccion_entrega || "").match(/\b(\d{5})\b/)?.[1] || prev.codigo_postal,
      }));
      setPinPedido(null);
      void promotionsService.paraCliente(cliente.telefono).then((response) => {
        handlePromotionSelect(response.data?.promotion || null);
      }).catch(() => {});
    } else {
      setSelectedCliente(null);
      handlePromotionSelect(null);
      setFormData(prev => ({
        ...prev,
        fkid_cliente: "",
        telefono_referencia: "",
        email_referencia: "",
        fkid_ciudad: "",
        direccion_entrega: "",
        codigo_postal: "",
      }));
    }
  };

  const calculateSubtotal = () => {
    const productsTotal = products.reduce((total, product) => {
      const subtotal = product.cantidad * product.precio_unidad;
      const discount = (subtotal * product.descuento_producto) / 100;
      return total + (subtotal - discount);
    }, 0);

    const packagesTotal = packages.reduce((total, pkg) => {
      const subtotal = pkg.cantidad * pkg.precio_unidad;
      const discount = (subtotal * pkg.descuento_paquete) / 100;
      return total + (subtotal - discount);
    }, 0);

    return productsTotal + packagesTotal;
  };

  const lineasPromo = () => products.map((product) => ({
    fkid_producto: product.fkid_producto,
    cantidad: product.cantidad,
    precio_total: product.cantidad * product.precio_unidad * (1 - (product.descuento_producto || 0) / 100),
  }));

  const extras = adicionales
    .map((item) => ({ concepto: item.concepto.trim(), costo: Number(item.costo) || 0 }))
    .filter((item) => item.concepto && item.costo > 0);
  const sueltos = products.filter((product) => product.fkid_producto && product.producto && product.cantidad > 0);
  const envio = packages.some((pkg) => pkg.fkid_paquete) || sueltos.length !== 1
    ? 0
    : (() => {
        const producto = sueltos[0].producto;
        const minimo = Number(producto?.compra_minima) || 0;
        const cobro = Number(producto?.envio_bajo_minimo) || 0;
        return minimo >= 1 && sueltos[0].cantidad < minimo && cobro > 0 ? cobro : 0;
      })();
  const calculateTotal = () => Math.max(0, calculateSubtotal() - montoDePromo(selectedPromotion, calculateSubtotal(), lineasPromo())) + envio + extras.reduce((sum, item) => sum + item.costo, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!order) return;

    // Validaciones básicas
    if (!formData.fkid_cliente || !formData.direccion_entrega || !formData.fkid_ciudad || !formData.metodo_pago || !formData.fecha_entrega_estimada) {
      toast({
        title: "Error",
        description: "Por favor completa los campos obligatorios: Cliente, Dirección, Ciudad, Fecha de entrega y Método de Pago",
        variant: "destructive"
      });
      return;
    }

    const codigoPostal = formData.codigo_postal.replace(/\D/g, "").slice(0, 5);
    const falta = faltaDireccion(partesDe(partes), codigoPostal);
    if (falta) {
      toast({
        title: "Dirección",
        description: falta,
        variant: "destructive",
      });
      return;
    }

    const productosValidos = products.filter((p) => p.fkid_producto && p.producto);
    const paquetesValidos = packages.filter((p) => p.fkid_paquete && p.paquete);

    if (productosValidos.length === 0 && paquetesValidos.length === 0) {
      toast({
        title: "Error",
        description: "Debes agregar al menos un producto o paquete al pedido",
        variant: "destructive"
      });
      return;
    }

    for (let i = 0; i < productosValidos.length; i++) {
      const product = productosValidos[i];
      if (product.cantidad <= 0) {
        toast({
          title: "Error",
          description: `El producto ${i + 1} debe tener una cantidad válida`,
          variant: "destructive"
        });
        return;
      }
      if (Number(product.producto?.precio_venta || 0) <= 0) {
        toast({
          title: "Error",
          description: `El producto ${i + 1} no tiene un precio válido del inventario`,
          variant: "destructive"
        });
        return;
      }
    }

    for (let i = 0; i < paquetesValidos.length; i++) {
      const pkg = paquetesValidos[i];
      if (pkg.cantidad <= 0) {
        toast({
          title: "Error",
          description: `El paquete ${i + 1} debe tener una cantidad mayor a 0`,
          variant: "destructive"
        });
        return;
      }
      if (Number(pkg.paquete?.precio_final || pkg.precio_unidad || 0) <= 0) {
        toast({
          title: "Error",
          description: `El paquete ${i + 1} debe tener un precio válido`,
          variant: "destructive"
        });
        return;
      }
    }

    setLoading(true);

    try {
      const ciudad = cities.find((row) => String(row.id) === formData.fkid_ciudad) || order.ciudad;
      const direccion = direccionConCp(formData.direccion_entrega, codigoPostal);
      const partesPedido = partesDe(partes);
      const ubicado = await pinDelFormulario({
        escrita: direccion,
        partes: partesPedido,
        codigoPostal,
        ciudad: ciudad?.nombre,
        estado: ciudad?.departamento,
        fkid_ciudad: ciudad?.id,
        pin: pinPedido,
      });
      if (ubicado.sinUbicar) {
        toast({
          title: "Dirección sin ubicar",
          description: `${AVISO_SIN_UBICAR} El pedido se guarda, pero no va a aparecer en el mapa.`,
        });
      }

      const updateData: UpdateOrderData = {
        fkid_cliente: parseInt(formData.fkid_cliente),
        telefono_referencia: formData.telefono_referencia || undefined,
        email_referencia: formData.email_referencia || undefined,
        direccion_entrega: direccion,
        direccion_partes: hayPartes(partesPedido) ? partesPedido : null,
        ...(ubicado.pin ? {
          lat: ubicado.pin.lat,
          lng: ubicado.pin.lng,
          place_id: ubicado.pin.place_id,
          geocode_precision: ubicado.pin.geocode_precision,
          coordenadas_verificadas: Boolean(ubicado.pin.coordenadas_verificadas),
        } : !pinPedido ? {
          lat: null,
          lng: null,
          place_id: null,
          geocode_precision: null,
          coordenadas_verificadas: false,
        } : {}),
        fkid_ciudad: parseInt(formData.fkid_ciudad),
        fecha_entrega_estimada: formData.fecha_entrega_estimada,
        ventana: cities.find((row) => String(row.id) === formData.fkid_ciudad)?.entregas_por_horario === false
          ? "cualquiera"
          : formData.ventana,
        metodo_pago: formData.metodo_pago,
        notas: formData.notas || undefined,
        codigo_promocion: formData.codigo_promocion || undefined,
        adicionales: extras,
        productos: productosValidos.map(product => ({
          id: product.id, // Incluir ID para actualización
          fkid_producto: product.fkid_producto,
          cantidad: product.cantidad,
          precio_unidad: product.precio_unidad,
          descuento_producto: product.descuento_producto,
          notas_producto: product.notas_producto || undefined
        })),
        paquetes: paquetesValidos.map(pkg => ({
          id: pkg.id, // Incluir ID para actualización
          fkid_paquete: pkg.fkid_paquete,
          cantidad: pkg.cantidad,
          descuento_paquete: pkg.descuento_paquete,
          notas_paquete: pkg.notas_paquete || undefined
        }))
      };

      await ordersService.updateOrder(order.id, updateData);

      toast({
        title: "Pedido actualizado",
        description: "El pedido ha sido actualizado exitosamente",
      });

      onOrderUpdated();
      onOpenChange(false);
    } catch (error) {
      console.error("Error updating order:", error);
      toast({
        title: "Error",
        description: "No se pudo actualizar el pedido",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    requestClose();
  };

  const cityOptions = cities.map((city) => ({
    id: city.id,
    nombre: city.nombre,
    departamento: city.departamento,
  }));
  const savedCity = order?.ciudad;
  if (
    savedCity &&
    formData.fkid_ciudad &&
    String(savedCity.id) === formData.fkid_ciudad &&
    !cityOptions.some((city) => String(city.id) === formData.fkid_ciudad)
  ) {
    cityOptions.unshift({
      id: savedCity.id,
      nombre: savedCity.nombre,
      departamento: savedCity.departamento || "",
    });
  }

  const { ask, setAsk, requestClose, confirm, onOpenChange: guardClose } = useConfirmClose(
    () => onOpenChange(false),
    JSON.stringify({ form: formData, products, packages, partes }) !== baseline,
    loading,
  );

  function canNext() {
    if (step === 1) {
      return Boolean(
        formData.fkid_cliente &&
        formData.direccion_entrega &&
        formData.fkid_ciudad &&
        formData.codigo_postal.replace(/\D/g, "").length === 5 &&
        formData.fecha_entrega_estimada,
      );
    }
    if (step === 2) {
      const hayProducto = products.some((p) => p.fkid_producto && p.producto && p.cantidad > 0);
      const hayPaquete = packages.some((p) => p.fkid_paquete && p.paquete && p.cantidad > 0);
      return hayProducto || hayPaquete;
    }
    return Boolean(formData.metodo_pago);
  }

  if (!order) return null;

  return (
    <Dialog open={open} onOpenChange={guardClose}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-primary" />
            Editar pedido #{order.numero_pedido}
          </DialogTitle>
          <DialogDescription>
            Completa la información para actualizar el despacho en la flota oficial Miau Miau
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-6"
          onSubmit={(event) => {
            if (step < 3) {
              event.preventDefault();
              if (canNext()) setStep(step + 1);
              return;
            }
            void handleSubmit(event);
          }}
        >
          <div className="grid grid-cols-3 gap-2">
            {STEPS.map((item) => {
              const active = step === item.id;
              const done = step > item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id < step || (item.id === step + 1 && canNext())) setStep(item.id);
                  }}
                  className={`rounded-xl px-3 py-3 text-left ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : done
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  <span className="block text-xs font-medium">{item.id}</span>
                  <span className="block text-sm font-semibold leading-tight">{item.title}</span>
                </button>
              );
            })}
          </div>

          {step === 1 ? (
          <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-4 w-4" />
                Información del Cliente
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="fkid_cliente">Cliente *</Label>
                  <ClienteSelector
                    value={formData.fkid_cliente || undefined}
                    onValueChange={handleClientChange}
                    placeholder="Buscar y seleccionar cliente..."
                    disabled={loading}
                  />
                </div>

                {selectedCliente && (
                  <div className="md:col-span-2 p-3 bg-blue-50 rounded-lg border border-blue-200">
                    <div className="flex items-center gap-2 text-sm text-blue-800">
                      <User className="h-4 w-4" />
                      <span className="font-medium">Cliente seleccionado:</span>
                    </div>
                    <div className="mt-2 text-sm text-blue-700">
                      <div><strong>Nombre:</strong> {selectedCliente.nombre_completo}</div>
                      <div><strong>Teléfono:</strong> {selectedCliente.telefono}</div>
                      {selectedCliente.email && <div><strong>Email:</strong> {selectedCliente.email}</div>}
                      {selectedCliente.ciudad && (
                        <div><strong>Ciudad:</strong> {selectedCliente.ciudad.nombre}, {selectedCliente.ciudad.departamento}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="telefono_referencia">Teléfono de Referencia</Label>
                  <div className="relative">
                    <Phone className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="telefono_referencia"
                      value={formData.telefono_referencia}
                      onChange={(e) => setFormData(prev => ({ ...prev, telefono_referencia: e.target.value }))}
                      className="pl-8"
                      placeholder="Teléfono de contacto"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email_referencia">Email de Referencia</Label>
                  <div className="relative">
                    <Mail className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email_referencia"
                      type="email"
                      value={formData.email_referencia}
                      onChange={(e) => setFormData(prev => ({ ...prev, email_referencia: e.target.value }))}
                      className="pl-8"
                      placeholder="Email de contacto"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="fkid_ciudad">Ciudad *</Label>
                  <Select
                    value={formData.fkid_ciudad || undefined}
                    onValueChange={(value) => {
                      // El select nativo del formulario emite "" mientras las opciones
                      // aún no existen y eso borraba la ciudad ya guardada en el pedido.
                      if (!value) return;
                      const city = cities.find((row) => String(row.id) === value);
                      setFormData(prev => ({
                        ...prev,
                        fkid_ciudad: value,
                        ventana: city?.entregas_por_horario === false ? "cualquiera" : prev.ventana,
                      }));
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona una ciudad" />
                    </SelectTrigger>
                    <SelectContent>
                      {cityOptions.map((city) => (
                        <SelectItem key={city.id} value={city.id.toString()}>
                          {city.departamento ? `${city.nombre} - ${city.departamento}` : city.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="direccion_entrega">Dirección de Entrega *</Label>
                <AddressPinField
                  direccion={formData.direccion_entrega}
                  codigoPostal={formData.codigo_postal}
                  ciudad={cities.find((row) => String(row.id) === formData.fkid_ciudad) || order.ciudad}
                  onDireccion={(value) => setFormData((prev) => ({ ...prev, direccion_entrega: value }))}
                  onCodigoPostal={(value) => setFormData((prev) => ({ ...prev, codigo_postal: value }))}
                  pin={pinPedido}
                  onPin={setPinPedido}
                  onPartes={(siguientes) => setPartes((prev) => ({ ...prev, ...siguientes }))}
                  onAuto={() => setNumeroAuto(true)}
                  onAvisoCp={() => toast({
                    title: "Código postal",
                    description: "No vimos 5 dígitos en la dirección. Llénalo a mano.",
                  })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="codigo_postal">Código postal *</Label>
                <Input
                  id="codigo_postal"
                  inputMode="numeric"
                  maxLength={5}
                  value={formData.codigo_postal}
                  onChange={(e) => setFormData(prev => ({ ...prev, codigo_postal: e.target.value.replace(/\D/g, "").slice(0, 5) }))}
                  placeholder="34000"
                />
              </div>
              <CamposDireccion
                partes={partes}
                onChange={setPartes}
                ciudad={(cities.find((row) => String(row.id) === formData.fkid_ciudad) || order.ciudad)?.nombre}
                estado={(cities.find((row) => String(row.id) === formData.fkid_ciudad) || order.ciudad)?.departamento}
                onCodigoPostal={(value) => setFormData((prev) => ({ ...prev, codigo_postal: value }))}
                onPin={setPinPedido}
                resaltarNumero={numeroAuto}
                onNumeroEditado={() => setNumeroAuto(false)}
              />
            </CardContent>
          </Card>

          {/* Información del Pedido */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PackageIcon className="h-4 w-4" />
                Información del Pedido
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="fecha_entrega_estimada">Fecha de Entrega Estimada *</Label>
                  <DateField
                    id="fecha_entrega_estimada"
                    value={formData.fecha_entrega_estimada}
                    onChange={(value) => setFormData((prev) => ({ ...prev, fecha_entrega_estimada: value }))}
                  />
                </div>
                {cities.find((row) => String(row.id) === formData.fkid_ciudad)?.entregas_por_horario === false ? null : (
                <div className="space-y-2 md:col-span-2">
                  <Label>Ventana de entrega</Label>
                  <div role="group" aria-label="Ventana de entrega" className="grid grid-cols-3 gap-2">
                    {VENTANAS_ENTREGA.map((item) => {
                      const active = formData.ventana === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setFormData((prev) => ({ ...prev, ventana: item.id }))}
                          className={`rounded-xl border px-3 py-2 text-left ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground"}`}
                        >
                          <span className="block text-sm font-semibold">{item.label}</span>
                          <span className={`block text-xs ${active ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{item.rango}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}
              </div>
            </CardContent>
          </Card>
          </>
          ) : null}

          {step === 2 ? (
          <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PackageIcon className="h-4 w-4" />
                Productos
              </CardTitle>
              <CardDescription>
                Sueltos, si los hay. Un combo basta para el pedido.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {products.map((product, index) => (
                <div key={index} className="p-4 border rounded-lg space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-medium">Producto {index + 1}</h4>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeProduct(index)}
                      className="text-red-600 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Producto *</Label>
                      <ProductSelector
                        key={`product-${index}-${product.fkid_producto || 'new'}`}
                        value={product.fkid_producto && product.fkid_producto > 0 ? product.fkid_producto : undefined}
                        onValueChange={(selectedProduct) => handleProductSelect(index, selectedProduct)}
                        placeholder="Buscar y seleccionar producto..."
                        disabled={loading}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={`cantidad-${index}`}>Cantidad *</Label>
                      <Input
                        id={`cantidad-${index}`}
                        type="number"
                        min="1"
                        value={product.cantidad}
                        onChange={(e) => updateProduct(index, 'cantidad', parseInt(e.target.value) || 1)}
                        placeholder="Cantidad"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Precio por Unidad</Label>
                      <div className="p-2 bg-gray-50 border rounded text-sm">
                        {product.producto ? 
                          `$${Number(product.producto.precio_venta || 0).toFixed(2)}` : 
                          'Selecciona un producto'
                        }
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={`descuento-${index}`}>Descuento (%)</Label>
                      <Input
                        id={`descuento-${index}`}
                        type="number"
                        min="0"
                        max="100"
                        value={product.descuento_producto}
                        onChange={(e) => updateProduct(index, 'descuento_producto', parseFloat(e.target.value) || 0)}
                        placeholder="0"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={`notas-producto-${index}`}>Notas del Producto</Label>
                      <Input
                        id={`notas-producto-${index}`}
                        value={product.notas_producto}
                        onChange={(e) => updateProduct(index, 'notas_producto', e.target.value)}
                        placeholder="Notas específicas para este producto"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Subtotal</Label>
                      <div className="p-2 bg-blue-50 border rounded text-sm font-medium">
                        {product.producto ? 
                          `$${((product.cantidad * Number(product.producto.precio_venta || 0)) * (1 - product.descuento_producto / 100)).toFixed(2)}` : 
                          '$0.00'
                        }
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              <Button
                type="button"
                variant="outline"
                onClick={addProduct}
                className="w-full"
              >
                <Plus className="h-4 w-4 mr-2" />
                Agregar Producto
              </Button>
            </CardContent>
          </Card>

          {/* Paquetes */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <PackageIcon className="h-4 w-4" />
                    Paquetes
                  </CardTitle>
                  <CardDescription>
                    Se cobra el precio del combo, no la suma de las piezas.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addPackage}
                  disabled={loading}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Agregar Paquete
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {packages.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <PackageIcon className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No hay paquetes agregados</p>
                  <p className="text-sm">Haz clic en "Agregar Paquete" para comenzar</p>
                </div>
              ) : (
                packages.map((pkg, index) => (
                  <div key={index} className="p-4 border rounded-lg space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="font-medium">Paquete {index + 1}</h4>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removePackage(index)}
                        disabled={loading}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="space-y-2">
                      <Label>Paquete *</Label>
                      <PackageSelector
                        key={`package-${index}-${pkg.fkid_paquete || 'new'}`}
                        value={pkg.fkid_paquete && pkg.fkid_paquete > 0 ? pkg.fkid_paquete : undefined}
                        onValueChange={(selectedPackage) => handlePackageSelect(index, selectedPackage)}
                        placeholder="Buscar y seleccionar paquete..."
                        disabled={loading}
                      />
                    </div>

                    {pkg.paquete && (
                      <div className="p-3 bg-muted rounded-lg space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">{pkg.paquete.nombre}</span>
                          <Badge variant="secondary">
                            ${Number(pkg.paquete.precio_final).toLocaleString('es-CO')}
                          </Badge>
                        </div>
                        {pkg.paquete.descripcion && (
                          <p className="text-xs text-muted-foreground">{pkg.paquete.descripcion}</p>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Cantidad *</Label>
                        <Input
                          type="number"
                          min="1"
                          value={pkg.cantidad}
                          onChange={(e) => updatePackage(index, 'cantidad', parseInt(e.target.value) || 1)}
                          placeholder="Cantidad"
                          required
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Precio por Unidad</Label>
                        {pkg.paquete ? (
                          <div className="p-2 bg-gray-50 rounded border">
                            <div className="text-sm font-medium">
                              ${Number(pkg.paquete.precio_final || 0).toLocaleString('es-CO')}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Precio del paquete
                            </div>
                          </div>
                        ) : (
                          <div className="p-2 bg-gray-50 rounded border text-sm text-muted-foreground">
                            Selecciona un paquete para ver el precio
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Descuento (%)</Label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={pkg.descuento_paquete}
                          onChange={(e) => updatePackage(index, 'descuento_paquete', parseFloat(e.target.value) || 0)}
                          placeholder="0"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Notas</Label>
                        <Input
                          type="text"
                          value={pkg.notas_paquete}
                          onChange={(e) => updatePackage(index, 'notas_paquete', e.target.value)}
                          placeholder="Notas adicionales..."
                        />
                      </div>
                    </div>

                    {pkg.paquete && pkg.cantidad > 0 && (
                      <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
                        <div className="flex justify-between items-center">
                          <span className="text-sm font-medium">Subtotal:</span>
                          <span className="text-sm font-bold">
                            ${((Number(pkg.paquete.precio_final) * pkg.cantidad) * (1 - (pkg.descuento_paquete / 100))).toLocaleString('es-CO', { minimumFractionDigits: 2 })}
                            {pkg.descuento_paquete > 0 && (
                              <span className="text-green-600"> - {pkg.descuento_paquete}% descuento</span>
                            )}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}

              <Button
                type="button"
                variant="outline"
                onClick={addPackage}
                className="w-full"
                disabled={loading}
              >
                <Plus className="h-4 w-4 mr-2" />
                Agregar Paquete
              </Button>
            </CardContent>
          </Card>
          </>
          ) : null}

          {step === 3 ? (
          <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-4 w-4" />
                Pago, promoción y notas
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="metodo_pago">Método de Pago *</Label>
                <Select value={formData.metodo_pago} onValueChange={(value: any) => setFormData(prev => ({ ...prev, metodo_pago: value }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona método de pago" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="efectivo">Efectivo</SelectItem>
                    <SelectItem value="tarjeta">Tarjeta</SelectItem>
                    <SelectItem value="transferencia">Transferencia</SelectItem>
                    <SelectItem value="pago_movil">Pago Móvil</SelectItem>
                    <SelectItem value="mixto">Mixto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Promoción</Label>
                <PromotionSelector
                  value={formData.codigo_promocion || undefined}
                  onValueChange={handlePromotionSelect}
                  placeholder="Buscar y seleccionar promoción..."
                  disabled={loading}
                />
                {selectedPromotion && (
                  <div className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
                    <p>{avisoPromo(selectedPromotion)}</p>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="notas">Instrucciones especiales y notas de entrega</Label>
                <Textarea
                  id="notas"
                  value={formData.notas}
                  onChange={(e) => setFormData((prev) => ({ ...prev, notas: e.target.value }))}
                  placeholder="Instrucciones especiales para la entrega..."
                  rows={3}
                />
              </div>
              <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <div className="flex items-center justify-between">
                  <Label>Adicionales</Label>
                  <Button type="button" variant="outline" size="sm" onClick={() => setAdicionales((prev) => [...prev, { concepto: "", costo: "" }])}>
                    <Plus className="mr-1 h-4 w-4" />
                    Agregar
                  </Button>
                </div>
                {adicionales.map((item, index) => (
                  <div key={index} className="grid grid-cols-[1fr_110px_auto] gap-2">
                    <Input
                      value={item.concepto}
                      onChange={(e) => setAdicionales((prev) => prev.map((row, i) => i === index ? { ...row, concepto: e.target.value } : row))}
                      placeholder="Concepto"
                    />
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.costo}
                      onChange={(e) => setAdicionales((prev) => prev.map((row, i) => i === index ? { ...row, costo: e.target.value } : row))}
                      placeholder="Costo"
                    />
                    <Button type="button" variant="ghost" size="icon" onClick={() => setAdicionales((prev) => prev.filter((_, i) => i !== index))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Resumen del Pedido</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span>${calculateSubtotal().toFixed(2)}</span>
                </div>
                {selectedPromotion && (
                  <div className="flex justify-between text-green-600">
                    <span>Descuento ({selectedPromotion.nombre}):</span>
                    <span>-${montoDePromo(selectedPromotion, calculateSubtotal(), lineasPromo()).toFixed(2)}</span>
                  </div>
                )}
                {envio > 0 ? (
                  <div className="flex justify-between">
                    <span>Envío por compra mínima:</span>
                    <span>${envio.toFixed(2)}</span>
                  </div>
                ) : null}
                {extras.map((item) => (
                  <div key={item.concepto} className="flex justify-between">
                    <span>{item.concepto}:</span>
                    <span>${item.costo.toFixed(2)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-bold text-lg border-t pt-2">
                  <span>Total:</span>
                  <span>${calculateTotal().toFixed(2)}</span>
                </div>
              </div>
            </CardContent>
          </Card>
          </>
          ) : null}

          <div className="flex items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              {step} de 3 · {step === 1 ? "Cliente y entrega" : step === 2 ? "Productos y paquetes" : "Pago y resumen"}
            </p>
            <div className="flex gap-2">
              {step === 1 ? (
                <Button type="button" variant="outline" onClick={handleClose} disabled={loading}>
                  Cancelar
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={() => setStep(step - 1)} disabled={loading}>
                  <ChevronLeft className="mr-1 h-4 w-4" />
                  Volver
                </Button>
              )}
              {step < 3 ? (
                <Button type="submit" disabled={!canNext() || loading}>
                  Siguiente
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              ) : (
                <Button type="submit" disabled={loading || !formData.metodo_pago}>
                  {loading ? "Actualizando..." : "Actualizar pedido"}
                </Button>
              )}
            </div>
          </div>
        </form>
      </DialogContent>
      <ConfirmCloseDialog open={ask} onOpenChange={setAsk} onConfirm={confirm} />
    </Dialog>
  );
};

export default EditOrderModal;
