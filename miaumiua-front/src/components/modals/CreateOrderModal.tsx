import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmCloseDialog, useConfirmClose } from "@/components/ConfirmClose";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { ordersService, CreateOrderData, VENTANAS_ENTREGA, type VentanaEntrega } from "@/services/ordersService";
import { clientesService, Cliente } from "@/services/clientesService";
import { citiesService, type City } from "@/services/citiesService";
import { Inventario, precioLista } from "@/services/inventariosService";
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
import { PARTES_VACIAS, faltaDireccion, hayPartes, ocultaDireccion, partesDe, type DireccionPartes } from "@/lib/direccionPedido";
import { DateField } from "@/components/ui/date-field";
import { Loader2, Plus, Trash2, X, Package as PackageIcon, Package2, ChevronLeft, ChevronRight, MapPin, ShoppingBag, Tag, User } from "lucide-react";

interface CreateOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOrderCreated: () => void;
}

interface ProductFormData {
  fkid_producto: number;
  cantidad: number;
  precio_unidad: number;
  descuento_producto: number;
  notas_producto: string;
  producto?: Inventario; // Para almacenar la información del producto seleccionado
}

interface PackageFormData {
  fkid_paquete: number;
  cantidad: number;
  precio_unidad: number;
  descuento_paquete: number;
  notas_paquete: string;
  paquete?: Package; // Para almacenar la información del paquete seleccionado
}

const STEPS = [
  { id: 1, title: "Cliente y entrega" },
  { id: 2, title: "Productos y paquetes" },
  { id: 3, title: "Pago y resumen" },
];

function money(n: number) {
  return `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function lineTotal(cantidad: number, precio: number, descuento: number) {
  return cantidad * Number(precio || 0) * (1 - Number(descuento || 0) / 100);
}

const EMPTY_ORDER_FORM = {
  fkid_cliente: "",
  telefono_referencia: "",
  email_referencia: "",
  direccion_entrega: "",
  codigo_postal: "",
  fkid_ciudad: "",
  fecha_entrega_estimada: "",
  ventana: "cualquiera" as VentanaEntrega,
  metodo_pago: "",
  notas: "",
  codigo_promocion: ""
};

const CreateOrderModal = ({ open, onOpenChange, onOrderCreated }: CreateOrderModalProps) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [direcciones, setDirecciones] = useState<Array<{ texto: string; partes: DireccionPartes | null }>>([]);
  const [partes, setPartes] = useState<DireccionPartes>(PARTES_VACIAS);
  /** Pedido creado con tarjeta pero falló la generación del link Stripe: permite reintentar sin recrear el pedido */
  const [pendingStripeOrderId, setPendingStripeOrderId] = useState<number | null>(null);
  const [stripeRetryLoading, setStripeRetryLoading] = useState(false);
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null);
  const [cities, setCities] = useState<City[]>([]);
  const [products, setProducts] = useState<ProductFormData[]>([]);
  const [packages, setPackages] = useState<PackageFormData[]>([]);
  const [selectedPromotion, setSelectedPromotion] = useState<Promotion | null>(null);
  const [adicionales, setAdicionales] = useState<Array<{ concepto: string; costo: string }>>([]);
  
  const [formData, setFormData] = useState(EMPTY_ORDER_FORM);
  const [pinPedido, setPinPedido] = useState<PinPedido | null>(null);
  const [numeroAuto, setNumeroAuto] = useState(false);
  const [step, setStep] = useState(1);
  const [wasOpen, setWasOpen] = useState(open);

  // Al pasar de cerrado a abierto, limpiar antes de pintar el contenido.
  // Un useEffect llega tarde: el selector ya montó con el cliente anterior
  // y su petición asíncrona lo vuelve a dejar seleccionado.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFormData(EMPTY_ORDER_FORM);
      setPartes(PARTES_VACIAS);
      setDirecciones([]);
      setPinPedido(null);
      setNumeroAuto(false);
      setSelectedCliente(null);
      setProducts([]);
      setPackages([]);
      setSelectedPromotion(null);
      setAdicionales([]);
      setPendingStripeOrderId(null);
      setStripeRetryLoading(false);
      setStep(1);
    }
  }

  // Cargar datos al abrir el modal
  useEffect(() => {
    if (open) {
      loadCities();
    }
  }, [open]);

  const loadCities = async () => {
    try {
      const response = await citiesService.getAllCities();
      if (response.success) {
        setCities(response.data.cities);
      }
    } catch (error) {
      console.error('Error al cargar ciudades:', error);
    }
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
    setProducts(products.filter((_, i) => i !== index));
  };

  const updateProduct = (index: number, field: keyof ProductFormData, value: string | number | Inventario) => {
    const updatedProducts = [...products];
    updatedProducts[index] = { ...updatedProducts[index], [field]: value };
    if (field === "cantidad" && updatedProducts[index].producto) {
      updatedProducts[index].precio_unidad = precioLista(updatedProducts[index].producto, {
        es_distribuidor: Boolean(selectedCliente?.es_distribuidor),
        cantidad: Number(value) || 0,
      });
    }
    setProducts(updatedProducts);
  };

  const handleProductSelect = (index: number, product: Inventario | null) => {
    const updatedProducts = [...products];
    
    if (product) {
      const cantidad = Number(product.compra_minima) > 0 ? Number(product.compra_minima) : 1;
      updatedProducts[index] = {
        ...updatedProducts[index],
        fkid_producto: product.id,
        cantidad,
        precio_unidad: precioLista(product, {
          es_distribuidor: Boolean(selectedCliente?.es_distribuidor),
          cantidad,
        }),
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
    setPackages(packages.filter((_, i) => i !== index));
  };

  const updatePackage = (index: number, field: keyof PackageFormData, value: string | number | Package) => {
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
        fkid_ciudad: cliente.fkid_ciudad.toString(),
        direccion_entrega: cliente.direccion_entrega || "",
        codigo_postal: (cliente.direccion_entrega || "").match(/\b(\d{5})\b/)?.[1] || prev.codigo_postal,
      }));
      setPartes(PARTES_VACIAS);
      setPinPedido(null);
      setNumeroAuto(false);
      void promotionsService.paraCliente(cliente.telefono).then((response) => {
        handlePromotionSelect(response.data?.promotion || null);
      }).catch(() => {});
      void ordersService.getOrdersByClient(cliente.id).then((response) => {
        const vistas = new Set<string>();
        const lista: Array<{ texto: string; partes: DireccionPartes | null }> = [];
        const meter = (texto: string, partesPedido?: DireccionPartes | null) => {
          const limpio = texto.trim();
          const clave = limpio.toLowerCase();
          if (limpio.length < 10 || vistas.has(clave) || ocultaDireccion(limpio, cliente.direcciones_ocultas)) return;
          vistas.add(clave);
          lista.push({ texto: limpio, partes: partesPedido ? partesDe(partesPedido) : null });
        };
        meter(cliente.direccion_entrega || "");
        for (const row of response.data?.pedidos || []) meter(row.direccion_entrega || "", row.direccion_partes ? partesDe(row.direccion_partes) : null);
        setDirecciones(lista);
        setPinPedido(null);
      }).catch(() => setDirecciones(cliente.direccion_entrega && !ocultaDireccion(cliente.direccion_entrega, cliente.direcciones_ocultas) ? [{ texto: cliente.direccion_entrega, partes: null }] : []));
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
      setPartes(PARTES_VACIAS);
      setDirecciones([]);
    }
  };

  const handleRetryStripeLink = async () => {
    if (pendingStripeOrderId == null) return;
    try {
      setStripeRetryLoading(true);
      const stripeRes = await ordersService.createStripePaymentLink(pendingStripeOrderId);
      const checkoutUrl = stripeRes.data?.url ?? stripeRes.data?.stripe_link_url;
      if (checkoutUrl) {
        toast({
          title: "Enlace generado",
          description: "Ya puedes abrir el checkout de Stripe o compartirlo con el cliente.",
          action: (
            <ToastAction
              altText="Abrir checkout de Stripe"
              onClick={() => window.open(checkoutUrl, "_blank", "noopener,noreferrer")}
            >
              Pagar con tarjeta
            </ToastAction>
          ),
        });
      } else {
        toast({
          title: "Enlace generado",
          description: "El link de pago se guardó correctamente.",
        });
      }
      setPendingStripeOrderId(null);
      onOrderCreated();
      onOpenChange(false);
    } catch (err) {
      console.error("Error al reintentar link Stripe:", err);
      toast({
        title: "No se pudo generar el link",
        description: err instanceof Error ? err.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setStripeRetryLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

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

    try {
      setLoading(true);
      setPendingStripeOrderId(null);

      const ciudad = cities.find((row) => String(row.id) === formData.fkid_ciudad);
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

       const orderData: CreateOrderData = {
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
         } : {}),
         fkid_ciudad: parseInt(formData.fkid_ciudad),
         fecha_entrega_estimada: formData.fecha_entrega_estimada,
         ventana: cities.find((row) => String(row.id) === formData.fkid_ciudad)?.entregas_por_horario === false
           ? "cualquiera"
           : formData.ventana,
         metodo_pago: formData.metodo_pago as any,
         notas: formData.notas || undefined,
         codigo_promocion: formData.codigo_promocion || undefined,
         adicionales: extras,
         productos: productosValidos.length > 0 ? productosValidos.map(p => ({
           fkid_producto: p.fkid_producto,
           cantidad: p.cantidad,
           precio_unidad: p.precio_unidad,
           descuento_producto: p.descuento_producto,
           notas_producto: p.notas_producto || undefined
         })) : undefined,
         paquetes: paquetesValidos.length > 0 ? paquetesValidos.map(p => ({
           fkid_paquete: p.fkid_paquete,
           cantidad: p.cantidad,
           descuento_paquete: p.descuento_paquete,
           notas_paquete: p.notas_paquete || undefined
         })) : undefined
       };

      const response = await ordersService.createOrder(orderData);

      if (!response.success) {
        toast({
          title: "Error",
          description: "No se pudo crear el pedido",
          variant: "destructive",
        });
        return;
      }

      const pedido = response.data.pedido;
      const numeroPedido = pedido.numero_pedido;
      const pedidoId = pedido.id;

      if (orderData.metodo_pago === "tarjeta") {
        try {
          const stripeRes = await ordersService.createStripePaymentLink(pedidoId);
          const checkoutUrl = stripeRes.data?.url ?? stripeRes.data?.stripe_link_url;
          if (checkoutUrl) {
            toast({
              title: "Pedido creado",
              description: `Pedido #${numeroPedido} creado. Abre el checkout para el cobro con tarjeta.`,
              action: (
                <ToastAction
                  altText="Abrir checkout de Stripe"
                  onClick={() => window.open(checkoutUrl, "_blank", "noopener,noreferrer")}
                >
                  Pagar con tarjeta
                </ToastAction>
              ),
            });
          } else {
            toast({
              title: "Pedido creado",
              description: `Pedido #${numeroPedido} creado exitosamente`,
            });
          }
          onOrderCreated();
          onOpenChange(false);
        } catch (stripeError) {
          console.error("Error al generar link Stripe:", stripeError);
          toast({
            title: "Pedido creado, sin link de pago",
            description:
              stripeError instanceof Error
                ? stripeError.message
                : "No se pudo generar el enlace de Stripe. Puedes reintentar desde abajo.",
            variant: "destructive",
          });
          setPendingStripeOrderId(pedidoId);
          onOrderCreated();
        }
      } else {
        toast({
          title: "Pedido creado",
          description: `Pedido #${numeroPedido} creado exitosamente`,
        });
        onOrderCreated();
        onOpenChange(false);
      }
    } catch (error) {
      console.error('Error al crear pedido:', error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Error al crear el pedido",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const subtotalProductos = products.reduce(
    (sum, p) => sum + lineTotal(p.cantidad, Number(p.precio_unidad || 0), p.descuento_producto),
    0
  );
  const subtotalPaquetes = packages.reduce(
    (sum, p) => sum + lineTotal(p.cantidad, Number(p.paquete?.precio_final || p.precio_unidad || 0), p.descuento_paquete),
    0
  );
  const subtotal = subtotalProductos + subtotalPaquetes;
  const descuentoPromo = montoDePromo(selectedPromotion, subtotal, products.map((p) => ({
    fkid_producto: p.fkid_producto,
    cantidad: p.cantidad,
    precio_total: lineTotal(p.cantidad, Number(p.precio_unidad || 0), p.descuento_producto),
  })));
  const totalConPromo = Math.max(0, subtotal - descuentoPromo);
  const sueltos = products.filter((p) => p.fkid_producto && p.producto && p.cantidad > 0);
  const envio = packages.some((p) => p.fkid_paquete) || sueltos.length !== 1
    ? 0
    : (() => {
        const producto = sueltos[0];
        const minimo = Number(producto.producto?.compra_minima) || 0;
        const cobro = Number(producto.producto?.envio_bajo_minimo) || 0;
        return minimo >= 1 && producto.cantidad < minimo && cobro > 0 ? cobro : 0;
      })();
  const extras = adicionales
    .map((item) => ({ concepto: item.concepto.trim(), costo: Number(item.costo) || 0 }))
    .filter((item) => item.concepto && item.costo > 0);
  const totalPedido = totalConPromo + envio + extras.reduce((sum, item) => sum + item.costo, 0);
  const itemsCount = products.filter((p) => p.fkid_producto).length + packages.filter((p) => p.fkid_paquete).length;

  const dirty = () =>
    step > 1
    || Boolean(selectedCliente)
    || products.length > 0
    || packages.length > 0
    || Boolean(selectedPromotion)
    || Boolean(pendingStripeOrderId)
    || Object.entries(formData).some(([key, value]) => value && value !== EMPTY_ORDER_FORM[key as keyof typeof EMPTY_ORDER_FORM]);

  const { ask, setAsk, requestClose, confirm, onOpenChange: guardClose } = useConfirmClose(
    () => onOpenChange(false),
    dirty(),
    loading || stripeRetryLoading,
  );

  function canNext() {
    if (step === 1) return Boolean(formData.fkid_cliente && formData.direccion_entrega && formData.fkid_ciudad && !faltaDireccion(partesDe(partes), formData.codigo_postal));
    if (step === 2) {
      const hayProducto = products.some((p) => p.fkid_producto && p.producto && p.cantidad > 0);
      const hayPaquete = packages.some((p) => p.fkid_paquete && p.paquete && p.cantidad > 0);
      return hayProducto || hayPaquete;
    }
    return true;
  }

  const resumen = (
    <div className="space-y-3 rounded-xl bg-muted/50 p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Resumen del pedido</p>
        <span className="text-xs text-muted-foreground">{itemsCount} ítems</span>
      </div>
      <div className="space-y-1 text-sm">
        {packages.filter((p) => p.paquete && p.fkid_paquete).map((p, i) => (
          <div key={`pkg-${p.fkid_paquete}-${i}`} className="flex justify-between">
            <span>{p.paquete?.nombre} × {p.cantidad}</span>
            <span>{money(lineTotal(p.cantidad, Number(p.paquete?.precio_final || 0), p.descuento_paquete))}</span>
          </div>
        ))}
        {subtotalProductos > 0 ? <div className="flex justify-between"><span>Subtotal productos</span><span>{money(subtotalProductos)}</span></div> : null}
        {subtotalPaquetes > 0 && packages.every((p) => !p.paquete) ? <div className="flex justify-between"><span>Subtotal paquetes</span><span>{money(subtotalPaquetes)}</span></div> : null}
        {selectedPromotion ? (
          <div className="flex justify-between text-emerald-700">
            <span>Promo {selectedPromotion.codigo}</span>
            <span>-{money(descuentoPromo)}</span>
          </div>
        ) : null}
        {envio > 0 ? <div className="flex justify-between"><span>Envío por compra mínima</span><span>{money(envio)}</span></div> : null}
        {extras.map((item) => (
          <div key={item.concepto} className="flex justify-between">
            <span>{item.concepto}</span>
            <span>{money(item.costo)}</span>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-base font-semibold">
        <span>Total</span>
        <span className="text-primary">{money(totalPedido)}</span>
      </div>
      {selectedCliente ? (
        <p className="text-xs text-muted-foreground">
          {selectedCliente.nombre_completo}
          {formData.direccion_entrega ? ` · ${formData.direccion_entrega}` : ""}
        </p>
      ) : null}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={guardClose}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-primary" />
            Nuevo pedido
          </DialogTitle>
          <DialogDescription>
            Completa la información para crear un despacho en la flota oficial Miau Miau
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
            <div className="space-y-6">
              <section className="space-y-4">
                <h3 className="flex items-center gap-2 text-base font-semibold">
                  <User className="h-4 w-4 text-primary" />
                  Información del cliente
                </h3>
                <div className="space-y-2">
                  <Label htmlFor="fkid_cliente">Cliente *</Label>
                  <ClienteSelector
                    value={formData.fkid_cliente || undefined}
                    onValueChange={handleClientChange}
                    placeholder="Buscar y seleccionar cliente..."
                    disabled={loading}
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="telefono_referencia">Teléfono de referencia</Label>
                    <Input
                      id="telefono_referencia"
                      value={formData.telefono_referencia}
                      onChange={(e) => handleInputChange("telefono_referencia", e.target.value)}
                      placeholder="+584121234567"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email_referencia">Email de referencia</Label>
                    <Input
                      id="email_referencia"
                      type="email"
                      value={formData.email_referencia}
                      onChange={(e) => handleInputChange("email_referencia", e.target.value)}
                      placeholder="cliente@email.com"
                    />
                  </div>
                </div>
              </section>
              <section className="space-y-4">
                <h3 className="flex items-center gap-2 text-base font-semibold">
                  <MapPin className="h-4 w-4 text-primary" />
                  Detalles de entrega
                </h3>
                <div className="space-y-2">
                  <Label htmlFor="direccion_entrega">Dirección de entrega *</Label>
                  {direcciones.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {direcciones.map((direccion) => (
                        <div key={direccion.texto} className="group relative">
                          <button type="button" className="rounded-md bg-muted py-1 pl-2 pr-7 text-left text-sm" onClick={() => {
                            handleInputChange("direccion_entrega", direccion.texto);
                            const cp = direccion.texto.match(/\b(\d{5})\b/)?.[1];
                            if (cp) handleInputChange("codigo_postal", cp);
                            setPartes(direccion.partes || PARTES_VACIAS);
                            setPinPedido(null);
                          }}>{direccion.texto}</button>
                          <button
                            type="button"
                            aria-label="Quitar dirección guardada"
                            className="absolute right-1 top-1/2 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground group-hover:flex"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!selectedCliente) return;
                              const ocultas = [...new Set([...(selectedCliente.direcciones_ocultas || []), direccion.texto])];
                              setDirecciones((prev) => prev.filter((row) => row.texto !== direccion.texto));
                              setSelectedCliente({ ...selectedCliente, direcciones_ocultas: ocultas });
                              void clientesService.updateCliente(selectedCliente.id, { direcciones_ocultas: ocultas }).catch(() => {
                                toast({ title: "No se pudo quitar", description: "La dirección sigue en la lista.", variant: "destructive" });
                              });
                            }}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <AddressPinField
                    direccion={formData.direccion_entrega}
                    codigoPostal={formData.codigo_postal}
                    ciudad={cities.find((row) => String(row.id) === formData.fkid_ciudad)}
                    onDireccion={(value) => handleInputChange("direccion_entrega", value)}
                    onCodigoPostal={(value) => handleInputChange("codigo_postal", value)}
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
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="codigo_postal">Código postal *</Label>
                    <Input
                      id="codigo_postal"
                      inputMode="numeric"
                      maxLength={5}
                      value={formData.codigo_postal}
                      onChange={(e) => handleInputChange("codigo_postal", e.target.value.replace(/\D/g, "").slice(0, 5))}
                      placeholder="34000"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="fkid_ciudad">Ciudad *</Label>
                    <Select value={formData.fkid_ciudad} onValueChange={(value) => {
                      handleInputChange("fkid_ciudad", value);
                      const city = cities.find((row) => String(row.id) === value);
                      if (city?.entregas_por_horario === false) handleInputChange("ventana", "cualquiera");
                    }}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona una ciudad" />
                      </SelectTrigger>
                      <SelectContent>
                        {cities.map((city) => (
                          <SelectItem key={city.id} value={city.id.toString()}>
                            {city.nombre} - {city.departamento}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="fecha_entrega_estimada">Fecha de entrega *</Label>
                    <DateField
                      id="fecha_entrega_estimada"
                      value={formData.fecha_entrega_estimada}
                      onChange={(value) => handleInputChange("fecha_entrega_estimada", value)}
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
                            onClick={() => handleInputChange("ventana", item.id)}
                            className={`rounded-xl border px-3 py-2 text-left ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground"}`}
                          >
                            <span className="block text-sm font-semibold">{item.label}</span>
                            <span className={`block text-xs ${active ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{item.rango}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Mañana 9:30–12:00, tarde 12:00–17:00. Cualquier hora no fija un rango.
                    </p>
                  </div>
                  )}
                </div>
                <CamposDireccion
                  partes={partes}
                  onChange={setPartes}
                  ciudad={cities.find((row) => String(row.id) === formData.fkid_ciudad)?.nombre}
                  estado={cities.find((row) => String(row.id) === formData.fkid_ciudad)?.departamento}
                  onCodigoPostal={(value) => handleInputChange("codigo_postal", value)}
                  onPin={setPinPedido}
                  resaltarNumero={numeroAuto}
                  onNumeroEditado={() => setNumeroAuto(false)}
                />
              </section>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
              <div className="space-y-6">
          {/* Productos */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <PackageIcon className="h-5 w-5" />
                    Productos
                  </CardTitle>
                  <CardDescription>
                    Sueltos, si los hay. Un combo basta para el pedido.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addProduct}
                  disabled={loading}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Agregar Producto
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {products.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <PackageIcon className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No hay productos agregados</p>
                  <p className="text-sm">Haz clic en "Agregar Producto" para comenzar</p>
                </div>
              ) : (
                products.map((product, index) => (
                  <Card key={index} className="border-dashed">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">
                          Producto {index + 1}
                        </CardTitle>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeProduct(index)}
                          disabled={loading}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-2">
                        <Label>Producto *</Label>
                        <ProductSelector
                          value={product.fkid_producto || undefined}
                          onValueChange={(selectedProduct) => handleProductSelect(index, selectedProduct)}
                          placeholder="Buscar y seleccionar producto..."
                          disabled={loading}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Cantidad *</Label>
                           <Input
                             type="number"
                             min="1"
                             max={product.producto?.stock_inicial || 999}
                             value={product.cantidad}
                             onChange={(e) => updateProduct(index, 'cantidad', parseInt(e.target.value) || 1)}
                             placeholder="Cantidad"
                             required
                           />
                           {product.producto && (
                             <p className="text-xs text-muted-foreground">
                               Stock disponible: {product.producto.stock_inicial}
                             </p>
                           )}
                        </div>

                        <div className="space-y-2">
                          <Label>Precio por Unidad</Label>
                          {product.producto ? (
                            <div className="p-2 bg-gray-50 rounded border">
                              <div className="text-sm font-medium">
                                ${Number(product.precio_unidad || 0).toFixed(2)}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {selectedCliente?.es_distribuidor
                                  ? "Precio distribuidor"
                                  : "Precio de lista"}
                              </div>
                            </div>
                          ) : (
                            <div className="p-2 bg-gray-50 rounded border text-sm text-muted-foreground">
                              Selecciona un producto para ver el precio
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
                            value={product.descuento_producto}
                            onChange={(e) => updateProduct(index, 'descuento_producto', parseInt(e.target.value) || 0)}
                            placeholder="0"
                          />
                        </div>

                        <div className="space-y-2">
                          <Label>Stock del Producto</Label>
                           <div className="p-2 bg-gray-50 rounded text-sm">
                             {product.producto ? (
                               <div>
                                 <strong>Stock:</strong> {product.producto.stock_inicial} unidades
                                 {product.producto.stock_inicial < product.cantidad && (
                                   <span className="text-red-600 ml-2">⚠️ Stock insuficiente</span>
                                 )}
                               </div>
                             ) : (
                               <span className="text-muted-foreground">Selecciona un producto</span>
                             )}
                           </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label>Notas del Producto</Label>
                        <Textarea
                          value={product.notas_producto}
                          onChange={(e) => updateProduct(index, 'notas_producto', e.target.value)}
                          placeholder="Notas especiales para este producto..."
                          rows={2}
                        />
                      </div>

                      {product.cantidad > 0 && product.producto && (
                        <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
                          <div className="text-sm">
                            <div className="flex justify-between items-center mb-1">
                              <span><strong>Subtotal:</strong></span>
                              <span className="font-bold text-blue-800">
                                ${(product.cantidad * Number(product.precio_unidad || 0) * (1 - product.descuento_producto / 100)).toFixed(2)}
                              </span>
                            </div>
                            <div className="text-xs text-blue-700">
                              {product.cantidad} × ${Number(product.precio_unidad || 0).toFixed(2)}
                              {product.descuento_producto > 0 && (
                                <span> - {product.descuento_producto}% descuento</span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </CardContent>
          </Card>

          {/* Paquetes */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Package2 className="h-5 w-5" />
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
                  <Package2 className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No hay paquetes agregados</p>
                  <p className="text-sm">Haz clic en "Agregar Paquete" para comenzar</p>
                </div>
              ) : (
                packages.map((pkg, index) => (
                  <Card key={index} className="border-dashed">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">
                          Paquete {index + 1}
                        </CardTitle>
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
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-2">
                        <Label>Paquete *</Label>
                        <PackageSelector
                          value={pkg.fkid_paquete || undefined}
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
                          {pkg.paquete.productos && pkg.paquete.productos.length > 0 && (
                            <p className="text-xs text-muted-foreground">
                              Incluye {pkg.paquete.productos.length} producto(s)
                            </p>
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
                    </CardContent>
                  </Card>
                ))
              )}
            </CardContent>
          </Card>
              </div>
              {resumen}
            </div>
          ) : null}

          {step === 3 ? (
            <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
              <div className="space-y-4">
                <h3 className="text-base font-semibold">Información de pago y notas</h3>
                <div className="space-y-2">
                  <Label htmlFor="metodo_pago">Método de pago *</Label>
                  <Select value={formData.metodo_pago} onValueChange={(value) => handleInputChange("metodo_pago", value)}>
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
                  <Label htmlFor="codigo_promocion">Aplicar promoción</Label>
                  <PromotionSelector
                    value={formData.codigo_promocion || undefined}
                    onValueChange={handlePromotionSelect}
                    placeholder="Buscar y seleccionar promoción..."
                    disabled={loading}
                    cityId={formData.fkid_ciudad ? parseInt(formData.fkid_ciudad, 10) : undefined}
                    esDistribuidor={Boolean(selectedCliente?.es_distribuidor)}
                  />
                  {selectedPromotion && (
                    <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
                      <p>{avisoPromo(selectedPromotion)}</p>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="notas">Instrucciones especiales y notas de entrega</Label>
                  <Textarea
                    id="notas"
                    value={formData.notas}
                    onChange={(e) => handleInputChange("notas", e.target.value)}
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
              </div>
              {resumen}
            </div>
          ) : null}

          {pendingStripeOrderId != null && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 space-y-3">
              <p className="text-sm text-destructive">
                El pedido quedó guardado, pero no se generó el enlace de pago con Stripe.
              </p>
              <Button
                type="button"
                variant="secondary"
                onClick={handleRetryStripeLink}
                disabled={stripeRetryLoading || loading}
              >
                {stripeRetryLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Reintentar generar link
              </Button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              {step} de 3 · {step === 1 ? "Cliente y entrega" : step === 2 ? "Productos y paquetes" : "Pago y resumen"}
            </p>
            <div className="flex gap-2">
              {step === 1 ? (
                <Button type="button" variant="outline" onClick={requestClose} disabled={loading || stripeRetryLoading}>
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
                <Button type="submit" disabled={loading || stripeRetryLoading || !formData.metodo_pago}>
                  {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Crear pedido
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

export default CreateOrderModal;