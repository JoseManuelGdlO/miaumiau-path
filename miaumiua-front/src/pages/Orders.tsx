import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePagination } from "@/components/TablePagination";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  Search, 
  Plus, 
  MoreHorizontal, 
  Edit, 
  Trash2, 
  Package, 
  Truck, 
  CheckCircle, 
  Clock, 
  XCircle,
  Loader2,
  Eye,
  Calendar,
  DollarSign,
  TrendingUp,
  Users
} from "lucide-react";
import { 
  canCreate, 
  canEdit, 
  canDelete, 
  canChangeOrderStatus, 
  canConfirmOrder, 
  canDeliverOrder, 
  canCancelOrder,
  canViewStats 
} from "@/utils/permissions";
import { useToast } from "@/hooks/use-toast";
import { ordersService, Order, OrderStatsResponse } from "@/services/ordersService";
import { notificationsService } from "@/services/notificationsService";
import { formatCount, formatMoney } from "@/utils/format";
import { StatCard } from "@/components/StatCard";
import { clientesService } from "@/services/clientesService";
import { citiesService } from "@/services/citiesService";
import CreateOrderModal from "@/components/modals/CreateOrderModal";
import EditOrderModal from "@/components/modals/EditOrderModal";
import ConfirmDeleteModal from "@/components/modals/ConfirmDeleteModal";

// Extend the Order interface to match API response
interface OrderWithAPI extends Order {
  createdAt?: string;
  fecha_creacion?: string;
  cliente?: {
    id: number;
    nombre_completo: string;
    telefono: string;
    email?: string;
  };
  ciudad?: {
    id: number;
    nombre: string;
    departamento: string;
  };
}

const Orders = () => {
  const { toast } = useToast();
  const [orders, setOrders] = useState<OrderWithAPI[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<OrderStatsResponse['data'] | null>(null);
  const [ventasDelMes, setVentasDelMes] = useState<{ valor: number; formatoMoneda: string; cambioFormato: string } | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>("all");
  const [fechaPedido, setFechaPedido] = useState<string>("");
  const [fechaEntrega, setFechaEntrega] = useState<string>("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<OrderWithAPI | null>(null);
  const [selectedOrderForDelete, setSelectedOrderForDelete] = useState<OrderWithAPI | null>(null);
  const [detailsStripeRetryLoading, setDetailsStripeRetryLoading] = useState(false);
  const itemsPerPage = 10;

  const getStripeCheckoutUrl = (order: OrderWithAPI): string | null =>
    order.stripe_link_url ?? order.url ?? null;

  // Cargar pedidos y estadísticas al montar el componente
  useEffect(() => {
    loadOrders();
    loadStats();
  }, [currentPage, searchTerm, statusFilter, paymentMethodFilter, fechaPedido, fechaEntrega]);

  const loadOrders = async () => {
    try {
      setLoading(true);
      const response = await ordersService.getAllOrders({
        page: currentPage,
        limit: itemsPerPage,
        search: searchTerm || undefined,
        estado: statusFilter === 'all' ? undefined : statusFilter as any,
        metodo_pago: paymentMethodFilter === 'all' ? undefined : paymentMethodFilter as any,
        fecha_pedido: fechaPedido || undefined,
        fecha_entrega: fechaEntrega || undefined,
        // Sin el parámetro activos para traer todos los pedidos (activos e inactivos)
      });
      
      if (response.success) {
        setOrders(response.data.pedidos);
        setTotalPages(response.data.pagination.totalPages);
        setTotalOrders(response.data.pagination.total);
      }
    } catch (error) {
      console.error('Error al cargar pedidos:', error);
      toast({
        title: "Error",
        description: "No se pudieron cargar los pedidos",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const [orderStatsRes, dashboardRes] = await Promise.all([
        ordersService.getOrderStats(),
        notificationsService.getDashboardKPIs(new Date().getFullYear(), new Date().getMonth() + 1),
      ]);
      if (orderStatsRes.success) {
        setStats(orderStatsRes.data);
      }
      if (dashboardRes?.success && dashboardRes.data?.ventasDelMes) {
        setVentasDelMes({
          valor: dashboardRes.data.ventasDelMes.valor,
          formatoMoneda: dashboardRes.data.ventasDelMes.formatoMoneda,
          cambioFormato: dashboardRes.data.ventasDelMes.cambioFormato,
        });
      } else {
        setVentasDelMes(null);
      }
    } catch (error) {
      console.error('Error al cargar estadísticas:', error);
    }
  };

  const handleSearch = (value: string) => {
    setSearchTerm(value);
    setCurrentPage(1);
  };

  const handleStatusFilter = (value: string) => {
    setStatusFilter(value);
    setCurrentPage(1);
  };

  const handlePaymentMethodFilter = (value: string) => {
    setPaymentMethodFilter(value);
    setCurrentPage(1);
  };

  const handleFechaPedidoChange = (value: string) => {
    setFechaPedido(value);
    setCurrentPage(1);
  };

  const handleFechaEntregaChange = (value: string) => {
    setFechaEntrega(value);
    setCurrentPage(1);
  };

  const handleClearDateFilters = () => {
    setFechaPedido("");
    setFechaEntrega("");
    setCurrentPage(1);
  };

  const formatCurrency = (amount: number) => formatMoney(amount);

  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return 'N/A';
    
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return 'Fecha inválida';
      
      return date.toLocaleDateString('es-ES', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (error) {
      return 'Fecha inválida';
    }
  };

  // Obtener fecha de creación del pedido (la API puede devolverla en diferentes campos)
  const getOrderCreatedDate = (order: OrderWithAPI | null | undefined): string | undefined => {
    if (!order) return undefined;
    return order.created_at ?? order.createdAt ?? order.fecha_creacion;
  };

  const handleViewDetails = async (order: OrderWithAPI) => {
    try {
      // Cargar los datos completos del pedido desde el backend
      const response = await ordersService.getOrderById(order.id);
      if (response.success) {
        setSelectedOrder(response.data.pedido as OrderWithAPI);
        setIsDetailsModalOpen(true);
      } else {
        toast({
          title: "Error",
          description: "No se pudieron cargar los datos del pedido",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('Error al cargar pedido:', error);
      toast({
        title: "Error",
        description: "No se pudieron cargar los datos del pedido",
        variant: "destructive"
      });
    }
  };

  const handleEditOrder = async (order: OrderWithAPI) => {
    try {
      // Cargar los datos completos del pedido desde el backend
      const response = await ordersService.getOrderById(order.id);
      if (response.success) {
        setSelectedOrder(response.data.pedido as OrderWithAPI);
        setIsEditModalOpen(true);
      } else {
        toast({
          title: "Error",
          description: "No se pudieron cargar los datos del pedido",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('Error al cargar pedido:', error);
      toast({
        title: "Error",
        description: "No se pudieron cargar los datos del pedido",
        variant: "destructive"
      });
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      pendiente: { label: 'Pendiente', className: 'bg-yellow-100 text-yellow-800 border-yellow-200', icon: Clock },
      confirmado: { label: 'Confirmado', className: 'bg-blue-100 text-blue-800 border-blue-200', icon: CheckCircle },
      en_preparacion: { label: 'En Preparación', className: 'bg-orange-100 text-orange-800 border-orange-200', icon: Package },
      en_camino: { label: 'En Camino', className: 'bg-sky-100 text-sky-800 border-sky-200', icon: Truck },
      entregado: { label: 'Entregado', className: 'bg-green-100 text-green-800 border-green-200', icon: CheckCircle },
      no_entregado: { label: 'No Entregado', className: 'bg-red-100 text-red-800 border-red-200', icon: XCircle },
      cancelado: { label: 'Cancelado', className: 'bg-rose-100 text-rose-800 border-rose-200', icon: XCircle }
    };

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.pendiente;
    const Icon = config.icon;

    return (
      <Badge variant="outline" className={`flex items-center gap-1 ${config.className}`}>
        <Icon className="h-3 w-3" />
        {config.label}
      </Badge>
    );
  };

  const getPaymentMethodBadge = (method: string) => {
    const methodConfig = {
      efectivo: { label: 'Efectivo', className: 'bg-green-100 text-green-800 border-green-200' },
      tarjeta: { label: 'Tarjeta', className: 'bg-blue-100 text-blue-800 border-blue-200' },
      transferencia: { label: 'Transferencia', className: 'bg-purple-100 text-purple-800 border-purple-200' },
      pago_movil: { label: 'Pago Móvil', className: 'bg-orange-100 text-orange-800 border-orange-200' }
    };

    const config = methodConfig[method as keyof typeof methodConfig] || methodConfig.efectivo;
    return <Badge variant="outline" className={config.className}>{config.label}</Badge>;
  };

  const handleStatusChange = async (orderId: number, newStatus: string) => {
    try {
      await ordersService.changeOrderStatus(orderId, newStatus);
      toast({
        title: "Estado actualizado",
        description: `El pedido ha sido marcado como ${newStatus}`,
      });
      loadOrders();
    } catch (error) {
      console.error('Error al cambiar estado:', error);
      toast({
        title: "Error",
        description: "No se pudo cambiar el estado del pedido",
        variant: "destructive"
      });
    }
  };

  const handleRetryStripeFromDetails = async () => {
    if (!selectedOrder) return;
    try {
      setDetailsStripeRetryLoading(true);
      await ordersService.createStripePaymentLink(selectedOrder.id);
      const refreshed = await ordersService.getOrderById(selectedOrder.id);
      if (refreshed.success) {
        setSelectedOrder(refreshed.data.pedido as OrderWithAPI);
        const url = getStripeCheckoutUrl(refreshed.data.pedido as OrderWithAPI);
        toast({
          title: url ? "Enlace listo" : "Actualizado",
          description: url
            ? "El enlace de pago con Stripe está disponible."
            : "Se procesó la solicitud; revisa el enlace en unos segundos.",
        });
      }
    } catch (error) {
      console.error("Error al generar link Stripe:", error);
      toast({
        title: "No se pudo generar el link",
        description: error instanceof Error ? error.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setDetailsStripeRetryLoading(false);
    }
  };

  const handleDeleteOrder = async () => {
    if (!selectedOrderForDelete) return;

    try {
      await ordersService.deleteOrder(selectedOrderForDelete.id);
      toast({
        title: "Pedido eliminado",
        description: "El pedido ha sido eliminado correctamente",
      });
      setSelectedOrderForDelete(null);
      loadOrders();
    } catch (error) {
      console.error('Error al eliminar pedido:', error);
      toast({
        title: "Error",
        description: "No se pudo eliminar el pedido",
        variant: "destructive"
      });
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Pedidos</h1>
          <p className="text-muted-foreground">
            Gestiona todos los pedidos del sistema
          </p>
        </div>
        {canCreate('orders') && (
          <Button onClick={() => setIsCreateModalOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Nuevo Pedido
          </Button>
        )}
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="grid gap-4 md:grid-cols-4">
          <StatCard
            title="Total Pedidos"
            value={formatCount(stats.total_pedidos || 0)}
            hint={`${formatCount(stats.pedidos_pendientes || 0)} pendientes`}
            icon={Package}
            tone="primary"
          />
          <StatCard
            title="Ventas Totales"
            value={formatCurrency(stats.total_ventas || 0)}
            hint={`Promedio: ${formatCurrency(stats.promedio_pedido || 0)}`}
            icon={DollarSign}
            tone="primary"
          />
          <StatCard
            title="Ventas del Mes"
            value={ventasDelMes ? formatMoney(ventasDelMes.valor) : formatCurrency(stats.ventas_mes_actual || 0)}
            hint={ventasDelMes ? ventasDelMes.cambioFormato : `${stats.crecimiento_ventas != null && stats.crecimiento_ventas > 0 ? '+' : ''}${(stats.crecimiento_ventas ?? 0).toFixed(1)}% vs mes anterior`}
            icon={TrendingUp}
            tone="info"
          />
          <StatCard
            title="Entregados"
            value={formatCount(stats.pedidos_entregados || 0)}
            hint={`${formatCount(stats.pedidos_en_camino || 0)} en camino`}
            icon={CheckCircle}
            tone="success"
          />
        </div>
      )}

      {/* Orders Table */}
      <Card>
        <CardHeader>
          <CardTitle>Pedidos Registrados</CardTitle>
          <CardDescription>
            Lista completa de pedidos con filtros y búsqueda
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Search and Filters */}
          <div className="space-y-4 mb-6">
            <div className="flex items-center space-x-2">
              <div className="relative flex-1">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por número de pedido..."
                  value={searchTerm}
                  onChange={(e) => handleSearch(e.target.value)}
                  className="pl-8"
                />
              </div>
              <Select value={statusFilter} onValueChange={handleStatusFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Filtrar por estado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los estados</SelectItem>
                  <SelectItem value="pendiente">Pendiente</SelectItem>
                  <SelectItem value="confirmado">Confirmado</SelectItem>
                  <SelectItem value="en_preparacion">En Preparación</SelectItem>
                  <SelectItem value="en_camino">En Camino</SelectItem>
                  <SelectItem value="entregado">Entregado</SelectItem>
                  <SelectItem value="no_entregado">No Entregado</SelectItem>
                  <SelectItem value="cancelado">Cancelado</SelectItem>
                </SelectContent>
              </Select>
              <Select value={paymentMethodFilter} onValueChange={handlePaymentMethodFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Método de pago" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los métodos</SelectItem>
                  <SelectItem value="efectivo">Efectivo</SelectItem>
                  <SelectItem value="tarjeta">Tarjeta</SelectItem>
                  <SelectItem value="transferencia">Transferencia</SelectItem>
                  <SelectItem value="pago_movil">Pago Móvil</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* Date Filters */}
            <div className="flex items-center space-x-2">
              <div className="flex items-center space-x-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <div className="flex items-center space-x-2">
                  <label className="text-sm text-muted-foreground whitespace-nowrap">Fecha Pedido:</label>
                  <DateField
                    value={fechaPedido}
                    onChange={handleFechaPedidoChange}
                    placeholder="Fecha de pedido"
                    className="w-[180px]"
                  />
                </div>
                <div className="flex items-center space-x-2">
                  <label className="text-sm text-muted-foreground whitespace-nowrap">Fecha Entrega:</label>
                  <DateField
                    value={fechaEntrega}
                    onChange={handleFechaEntregaChange}
                    placeholder="Fecha de entrega"
                    className="w-[180px]"
                  />
                </div>
              </div>
              {(fechaPedido || fechaEntrega) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleClearDateFilters}
                >
                  <XCircle className="h-4 w-4 mr-1" />
                  Limpiar fechas
                </Button>
              )}
            </div>
          </div>

          {/* Table */}
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pedido</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Dirección</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Método Pago</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Fecha Entrega</TableHead>
                  <TableHead>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      <div className="flex items-center justify-center space-x-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Cargando pedidos...</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : orders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      No se encontraron pedidos
                    </TableCell>
                  </TableRow>
                ) : (
                  orders.map((order) => (
                    <TableRow key={order.id}>
                    <TableCell>
                        <div className="font-medium">#{order.numero_pedido}</div>
                        <div className="text-sm text-muted-foreground">
                          ID: {order.id}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                          <div className="font-medium">{order.cliente?.nombre_completo}</div>
                          <div className="text-sm text-muted-foreground">
                            {order.cliente?.telefono}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                        <div className="text-sm">
                          <div className="font-medium">{order.ciudad?.nombre}</div>
                          <div className="text-muted-foreground max-w-[200px] truncate">
                            {order.direccion_entrega}
                          </div>
                      </div>
                    </TableCell>
                    <TableCell>
                        {getStatusBadge(order.estado)}
                      </TableCell>
                      <TableCell>
                        {getPaymentMethodBadge(order.metodo_pago)}
                    </TableCell>
                    <TableCell>
                        <div className="font-medium">{formatCurrency(order.total)}</div>
                        {order.descuento_total > 0 && (
                          <div className="text-xs text-green-600">
                            -{formatCurrency(order.descuento_total)} desc.
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          {order.fecha_entrega_estimada ? (
                            <div>{formatDate(order.fecha_entrega_estimada)}</div>
                          ) : (
                            <div className="text-muted-foreground">Sin fecha</div>
                          )}
                          <div className="text-xs text-muted-foreground">
                            Creado: {formatDate(getOrderCreatedDate(order))}
                          </div>
                        </div>
                      </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" className="h-8 w-8 p-0">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => handleViewDetails(order)}>
                            <Eye className="mr-2 h-4 w-4" />
                            Ver Detalles
                          </DropdownMenuItem>
                            {canEdit('orders') && (
                              <DropdownMenuItem onClick={() => handleEditOrder(order)}>
                                <Edit className="mr-2 h-4 w-4" />
                                Editar
                              </DropdownMenuItem>
                            )}
                            {canConfirmOrder() && order.estado === 'pendiente' && (
                              <DropdownMenuItem onClick={() => handleStatusChange(order.id, 'confirmado')}>
                                <CheckCircle className="mr-2 h-4 w-4" />
                                Confirmar
                              </DropdownMenuItem>
                            )}
                            {canChangeOrderStatus() && order.estado === 'confirmado' && (
                              <DropdownMenuItem onClick={() => handleStatusChange(order.id, 'en_preparacion')}>
                                <Package className="mr-2 h-4 w-4" />
                                En Preparación
                              </DropdownMenuItem>
                            )}
                            {canChangeOrderStatus() && order.estado === 'en_preparacion' && (
                              <DropdownMenuItem onClick={() => handleStatusChange(order.id, 'en_camino')}>
                                <Truck className="mr-2 h-4 w-4" />
                                En Camino
                              </DropdownMenuItem>
                            )}
                            {canDeliverOrder() && order.estado === 'en_camino' && (
                              <DropdownMenuItem onClick={() => handleStatusChange(order.id, 'entregado')}>
                                <CheckCircle className="mr-2 h-4 w-4" />
                                Marcar Entregado
                              </DropdownMenuItem>
                            )}
                            {canDeliverOrder() && (order.estado as string) === 'no_entregado' && (
                              <DropdownMenuItem onClick={() => handleStatusChange(order.id, 'entregado')}>
                                <CheckCircle className="mr-2 h-4 w-4" />
                                Marcar Entregado
                              </DropdownMenuItem>
                            )}
                            {canChangeOrderStatus() && (order.estado === 'pendiente' || order.estado === 'en_camino' || order.estado === 'confirmado') && (
                              <DropdownMenuItem 
                                onClick={() => handleStatusChange(order.id, 'no_entregado')}
                                className="text-red-500"
                              >
                                <XCircle className="mr-2 h-4 w-4" />
                                No Entregado
                              </DropdownMenuItem>
                            )}
                            {canCancelOrder() && order.estado !== 'cancelado' && order.estado !== 'entregado' && (
                              <DropdownMenuItem 
                                onClick={() => handleStatusChange(order.id, 'cancelado')}
                                className="text-red-700"
                              >
                                <XCircle className="mr-2 h-4 w-4" />
                                Cancelar
                              </DropdownMenuItem>
                            )}
                            {canDelete('orders') && (
                              <DropdownMenuItem 
                                onClick={() => {
                                  setSelectedOrderForDelete(order);
                                  setIsDeleteModalOpen(true);
                                }}
                                className="text-red-900"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Eliminar
                              </DropdownMenuItem>
                            )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <TablePagination
            page={currentPage}
            pageSize={itemsPerPage}
            total={totalOrders}
            label="pedidos"
            onPageChange={setCurrentPage}
          />
        </CardContent>
      </Card>

      {/* Modals */}
      <CreateOrderModal 
        open={isCreateModalOpen} 
        onOpenChange={setIsCreateModalOpen} 
        onOrderCreated={loadOrders}
      />
      
      {/* Order Details Modal */}
      {selectedOrder && (
        <Dialog open={isDetailsModalOpen} onOpenChange={setIsDetailsModalOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
            <DialogHeader className="flex-shrink-0">
              <DialogTitle>Detalles del Pedido #{selectedOrder.numero_pedido}</DialogTitle>
            </DialogHeader>
            <div className="space-y-6 overflow-y-auto min-h-0 flex-1 pr-2">
              {/* Order Info */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <h4 className="font-semibold mb-2">Información del Pedido</h4>
                  <div className="space-y-1 text-sm">
                    <p><strong>Número:</strong> {selectedOrder.numero_pedido}</p>
                    <p><strong>Estado:</strong> {getStatusBadge(selectedOrder.estado)}</p>
                    <p><strong>Fecha:</strong> {formatDate(getOrderCreatedDate(selectedOrder))}</p>
                    <p><strong>Método de Pago:</strong> {selectedOrder.metodo_pago}</p>
                    <p><strong>Total:</strong> {formatCurrency(selectedOrder.total)}</p>
                    {Number(selectedOrder.envio) > 0 ? <p><strong>Envío por compra mínima:</strong> {formatCurrency(Number(selectedOrder.envio))}</p> : null}
                    {(selectedOrder.adicionales || []).map((item) => (
                      <p key={item.concepto}><strong>{item.concepto}:</strong> {formatCurrency(Number(item.costo))}</p>
                    ))}
                    {selectedOrder.metodo_pago === "tarjeta" &&
                      (() => {
                        const checkoutUrl = getStripeCheckoutUrl(selectedOrder);
                        return (
                          <div className="mt-3 space-y-2 rounded-md border bg-muted/40 p-3">
                            <p className="text-xs font-medium text-muted-foreground">
                              Pago con tarjeta (Stripe)
                            </p>
                            {checkoutUrl ? (
                              <a
                                href={checkoutUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm text-primary underline break-all"
                              >
                                {checkoutUrl}
                              </a>
                            ) : (
                              <div className="space-y-2">
                                <p className="text-sm text-muted-foreground">
                                  El enlace de pago aún no está disponible. Puedes generarlo de nuevo.
                                </p>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={handleRetryStripeFromDetails}
                                  disabled={detailsStripeRetryLoading}
                                >
                                  {detailsStripeRetryLoading && (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  )}
                                  Reintentar generar link
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                  </div>
                </div>
                <div>
                  <h4 className="font-semibold mb-2">Cliente</h4>
                  <div className="space-y-1 text-sm">
                    <p><strong>Nombre:</strong> {selectedOrder.cliente?.nombre_completo || 'N/A'}</p>
                    <p><strong>Teléfono:</strong> {selectedOrder.telefono_referencia || 'N/A'}</p>
                    <p><strong>Email:</strong> {selectedOrder.email_referencia || 'N/A'}</p>
                    <p><strong>Ciudad:</strong> {selectedOrder.ciudad?.nombre || 'N/A'}</p>
                  </div>
                </div>
              </div>
              
              {/* Delivery Info */}
              <div>
                <h4 className="font-semibold mb-2">Información de Entrega</h4>
                <div className="space-y-1 text-sm">
                  <p><strong>Dirección:</strong> {selectedOrder.direccion_entrega}</p>
                  <p><strong>Fecha Estimada:</strong> {formatDate(selectedOrder.fecha_entrega_estimada)}</p>
                  {selectedOrder.notas && (
                    <p><strong>Notas:</strong> {selectedOrder.notas}</p>
                  )}
                </div>
              </div>
              
              {/* Products */}
              {selectedOrder.productos && selectedOrder.productos.length > 0 && (
                <div>
                  <h4 className="font-semibold mb-2">Productos</h4>
                  <div className="space-y-2">
                    {selectedOrder.productos.map((product, index) => (
                      <div key={index} className="flex justify-between items-center p-3 border rounded">
                        <div>
                          <p className="font-medium">{product.producto?.nombre || 'Producto'}</p>
                          <p className="text-sm text-muted-foreground">
                            Cantidad: {product.cantidad} | Precio: {formatCurrency(product.precio_unidad)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-medium">{formatCurrency(product.cantidad * product.precio_unidad)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Packages */}
              {selectedOrder.paquetes && selectedOrder.paquetes.length > 0 && (
                <div>
                  <h4 className="font-semibold mb-2">Paquetes</h4>
                  <div className="space-y-2">
                    {selectedOrder.paquetes.map((pkg, index) => (
                      <div key={index} className="flex justify-between items-center p-3 border rounded">
                        <div>
                          <p className="font-medium">{pkg.paquete?.nombre || 'Paquete'}</p>
                          <p className="text-sm text-muted-foreground">
                            Cantidad: {pkg.cantidad} | Precio: {formatCurrency(pkg.precio_unidad)}
                            {pkg.paquete?.descripcion && (
                              <span className="block mt-1">{pkg.paquete.descripcion}</span>
                            )}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-medium">{formatCurrency(pkg.precio_total || (pkg.cantidad * pkg.precio_unidad))}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Show message if no products or packages */}
              {(!selectedOrder.productos || selectedOrder.productos.length === 0) && 
               (!selectedOrder.paquetes || selectedOrder.paquetes.length === 0) && (
                <div className="text-center py-4 text-muted-foreground">
                  <p>No hay productos ni paquetes en este pedido</p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
      
      {/* Edit Order Modal */}
      {selectedOrder && (
        <EditOrderModal
          open={isEditModalOpen}
          onOpenChange={setIsEditModalOpen}
        order={selectedOrder}
          onOrderUpdated={loadOrders}
      />
      )}

      {/* Confirm Delete Modal */}
      <ConfirmDeleteModal
        open={isDeleteModalOpen}
        onOpenChange={(open) => {
          setIsDeleteModalOpen(open);
          if (!open) {
            setSelectedOrderForDelete(null);
          }
        }}
        onConfirm={handleDeleteOrder}
        title="Eliminar Pedido"
        description={`¿Estás seguro de que deseas eliminar el pedido #${selectedOrderForDelete?.numero_pedido}? Esta acción no se puede deshacer.`}
        itemType="pedido"
      />
    </div>
  );
};

export default Orders;