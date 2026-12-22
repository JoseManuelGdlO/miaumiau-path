# Correcciones del prototipo Miau Miau

Aplicar los siete comentarios de las capturas sin cambiar el estilo actual y manteniendo llamadas, WhatsApp, comprobantes y asignaciones simulados.

1. **Carga:** permitir cambiar cantidades y añadir producto extra; recalcular el valor cargado, inventario y sobrantes del día.
2. **Perfil:** quitar el acceso duplicado a Soporte y separar las tarjetas de la información del repartidor para evitar superposiciones.
3. **Privacidad:** ocultar el teléfono del cliente en todas las pantallas y quitar el botón para llamarlo. Mantener contacto con Call Center.
4. **Pagos:** permitir cambiar entre efectivo, transferencia y mixto; registrar por separado efectivo y dinero virtual y validar los importes.
5. **Comprobantes:** solicitar foto simulada para transferencias, incluso si el pedido ya está pagado, antes de completar la entrega.
6. **Fin de ruta:** mantener al repartidor en la sección actual, renombrada **Actividades**, esperando una nueva asignación. Caja sigue disponible manualmente; no habrá liberación automática del Call Center.
7. **Validación:** recorrer carga, modificación, pago mixto, transferencia prepagada y fin de ruta; revisar perfil y totales en Caja.

## Detalles técnicos
- Estado compartido únicamente en memoria; sin servicios reales.
- La carga confirmada será la referencia de los cálculos del cierre.
- Mantener cuatro elementos inferiores: Actividades, Caja, Soporte y Perfil.