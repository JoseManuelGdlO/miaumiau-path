# App de repartidores Miau Miau

Fecha: 2026-10-06

El front de `jmgo-delivery-buddy` deja los datos de prueba y trabaja contra `miaumiau-backend`. `mobile` no redibuja pantallas: embebe el build del front en un WebView, igual que `car-advisor-bot`.

## Decisiones

- Módulo nuevo `/api/app-repartidor` dentro de `miaumiau-backend`. No se mete esta lógica en el CRUD de `/api/repartidores` ni en un backend aparte.
- Login existente: `POST /api/repartidores/login`. El resto de la app usa `authenticateRepartidor`.
- La oficina no gana pantalla. Atender es `PATCH /api/notificaciones/:id/marcar-leida`.
- El repartidor espera de verdad. No hay temporizador que dé la solicitud por atendida.
- El código de entrega es de 6 dígitos, se genera al asignar el pedido a la ruta y el repartidor lo pide en persona. Ninguna respuesta de la app lo incluye. No se envía por WhatsApp.
- El comprobante de transferencia y el del depósito de caja son fotos reales, guardadas en `uploads`.
- Puntos y logros son del repartidor. No usan `clientePuntosLedger`.
- El perfil vuelve a mostrar estadísticas y logros, además de entregas de hoy, efectivo y cierre de sesión.

## Arquitectura

Tres piezas:

1. **Backend.** `/api/app-repartidor` lee la ruta del día (`Ruta`, `RutaPedido`) y escribe el estado de entrega que ya existe. La carga del día, el código, la foto, los puntos y los logros son tablas o columnas nuevas.
2. **Front.** `jmgo-delivery-buddy/front` habla solo con ese módulo. Las pantallas actuales se conservan.
3. **App.** `jmgo-delivery-buddy/mobile` construye el front, copia `front/dist` a `www` y Capacitor lo abre en Android e iOS. La cámara nativa se usa para las fotos.

`en_ubicacion` no existe en el enum de `rutas_pedidos`. Llegar al domicilio pone `estado_entrega = en_camino` y llena `llego_en`. `entregado` y `no_entregado` siguen actualizando `Pedido` como hoy (`no_entregado` en el pedido, `fallido` en la ruta).

## Datos nuevos

Migraciones de Sequelize.

`pedidos.codigo_entrega`: string de 6 dígitos, nullable. Se llena en la misma operación que crea el `RutaPedido`, solo si todavía es null. Seis dígitos aleatorios. La comparación con lo que teclea el repartidor no revela el valor guardado.

`rutas_pedidos.llego_en`: fecha nullable.

`rutas_pedidos.codigo_validado_en`: fecha nullable. La llena `POST /pedidos/:id/codigo` cuando el código coincide. Se conserva hasta entregar o marcar no entregado. La app no recibe el código.

`jornadas_repartidor`

- `fkid_repartidor`, `fecha` (día de calendario de la ciudad del repartidor). Únicos juntos.
- `estado`: `borrador`, `esperando_call_center`, `validada`, `cerrada`.
- `fkid_notificacion` de la solicitud de check-in vigente.
- `efectivo_a_depositar`, `comprobante_deposito_path`, `cerrada_en`.

`jornada_cargas`

- `fkid_jornada`, `nombre`, `fkid_producto` nullable, `cantidad`, `precio_unitario`, `es_extra`.

`cobros_entrega`

- `fkid_pedido`, `fkid_repartidor`, `metodo` (`efectivo`, `transferencia`, `mixto`).
- `monto_efectivo`, `monto_transferencia`, `comprobante_path` nullable.
- Un cobro por pedido.

`repartidor_puntos_movimientos`

- `fkid_repartidor`, `puntos` (10), `saldo_posterior`, `fkid_pedido`.
- Un movimiento por pedido entregado.

`repartidor_logros`

- `fkid_repartidor`, `codigo`, `desbloqueado_en`.
- Códigos fijos, sin tabla catálogo: `primera_entrega`, `ruta_rapida`, `cien_puntos`, `racha_cinco_dias`, `heroe_cien_entregas`.

La notificación reutiliza `Notificacion`. En `datos`:

- `tipo`: `check_in`, `llamada_cliente`, `soporte`.
- `repartidor_id`.
- `jornada_id` o `pedido_id` cuando aplica.
- `motivo` en soporte: `llamada`, `incidencia`, `no_localizado`, `otro`.
- `estado_solicitud`: `abierta` o `cancelada`.

Prioridad `alta` para check-in y llamada. `media` para soporte.

## Reglas

Zona horaria: `City.timezone` del repartidor. Si no hay, `America/Mexico_City`.

Meta diaria: 8 entregas.

Puntos: 10 por pedido que pasa a `entregado`. `no_entregado` suma 0.

Logros, evaluados al registrar el movimiento:

- `primera_entrega`: al menos una entrega.
- `ruta_rapida`: 5 entregas en el mismo día.
- `cien_puntos`: saldo de 100 o más.
- `racha_cinco_dias`: al menos una entrega en 5 días de calendario seguidos.
- `heroe_cien_entregas`: 100 entregas.

Estadísticas: entregas de hoy, de la semana lunes a domingo, del mes calendario, puntos y avance contra la meta de 8.

Check-in: una jornada por repartidor y día. `PUT /jornada/carga` con la jornada en `borrador` o `validada` guarda las líneas. Si estaba `validada`, vuelve a `borrador` y hay que pedir validación otra vez. Si estaba `esperando_call_center` y las líneas cambian, responde 409, guarda las líneas nuevas, cancela la notificación vigente (`estado_solicitud = cancelada` y marcada leída) y deja la jornada en `borrador`. No crea la solicitud de reemplazo: el repartidor vuelve a llamar `POST /jornada/solicitar-validacion`. Solo la notificación vigente, leída y no cancelada, pasa la jornada a `validada`. Ese cambio lo hace el poll de la app, no el endpoint de oficina.

`cerrada` significa que el depósito quedó registrado. Los pedidos asignados después siguen en la lista y se pueden entregar. Se puede enviar la caja otra vez el mismo día; el último envío reemplaza efectivo y foto.

La cantidad entregada de un producto no puede superar la cantidad validada en la jornada menos lo ya entregado ese día. Ajustar un pedido actualiza sus `ProductoPedido`. Agregar una línea de la carga extra exige un `fkid_producto` resoluble por nombre en inventario; si no existe, se rechaza.

Efectivo no pide foto. Transferencia y mixto sí. En mixto, efectivo más transferencia es igual al total del pedido ya ajustado. Si la foto no se guarda, el pedido no pasa a `entregado`.

El teléfono del cliente no sale en ninguna respuesta de este módulo.

La consulta de una solicitud es cada 3 segundos. Un fallo de red deja la pantalla en espera y reintenta. Salir de la pantalla no cierra la solicitud.

## API

Todas, salvo el login, exigen el token de repartidor.

| Método y ruta | Hace |
| --- | --- |
| `GET /me` | Nombre, entregas de hoy, efectivo cobrado hoy, puntos, estado de la jornada |
| `GET /jornada` | Carga y estado del día |
| `PUT /jornada/carga` | Reemplaza las líneas. Si había una validación en espera, responde 409, cancela esa solicitud y deja la jornada en `borrador` |
| `POST /jornada/solicitar-validacion` | Crea la notificación de check-in y pasa a `esperando_call_center` |
| `GET /solicitudes/:notificacionId` | `{ atendida: boolean }`. Si es el check-in vigente y ya está leída, valida la jornada |
| `GET /pedidos` | Ruta de hoy, sin teléfono y sin código. Exige jornada `validada` o `cerrada` |
| `GET /pedidos/:id` | Detalle del pedido de esa ruta |
| `POST /pedidos/:id/llegada` | `en_camino` y `llego_en` |
| `POST /pedidos/:id/solicitar-llamada` | Notificación `llamada_cliente` |
| `POST /pedidos/:id/no-entregado` | Solo si la llamada de ese pedido ya fue atendida |
| `POST /pedidos/:id/codigo` | `{ valido: true }` o 422. Exige `llego_en` |
| `PUT /pedidos/:id/productos` | Ajusta cantidades contra el stock de la jornada. Exige código ya válido en esta jornada de entrega |
| `POST /pedidos/:id/entregar` | Multipart: método, montos y foto si aplica. Entrega, cobro y 10 puntos |
| `POST /caja` | Multipart: efectivo y foto del depósito. Permitido con jornada `validada` o `cerrada`. Pasa a `cerrada` |
| `POST /soporte` | Notificación `soporte`. `pedido_id` es opcional |
| `GET /estadisticas` | Hoy, semana, mes, puntos, meta 8 |
| `GET /logros` | Los cinco logros, con fecha si están desbloqueados |

El código válido se recuerda en el servidor para ese pedido hasta entregar o marcar no entregado. La app no vuelve a recibirlo.

## Errores

- **401.** Token ausente, inválido, vencido o repartidor inactivo. El front vuelve al login.
- **403.** Pedido de otra ruta, o entrega con jornada que no está `validada` ni `cerrada`. También `no-entregado` si la llamada de ese pedido no está atendida.
- **409.** Entregar un pedido que ya está `entregado` o `no_entregado`. También cambiar la carga mientras el check-in espera al Call Center: la solicitud vigente se cancela, las líneas nuevas quedan guardadas y la jornada vuelve a `borrador`.
- **422.** Código incorrecto, con el mismo mensaje siempre. Mixto que no suma el total. Transferencia o mixto sin foto. Cantidad por encima de la carga validada. Producto extra sin inventario. Caja sin foto.

## Front

`src/lib/api.ts` guarda el token y llama al módulo. El estado de `app-state` pasa a reflejar esas respuestas.

Pantallas nuevas, con el mismo lenguaje visual: `/profile/stats` y `/profile/achievements`, enlazadas desde el perfil.

Foto: si `Capacitor.isNativePlatform()`, `@capacitor/camera`. En el navegador, input de archivo con captura. Esas dependencias van en `front`. El proyecto `mobile` también declara `@capacitor/camera` para que `cap sync` enlace el plugin nativo.

`VITE_API_BASE_URL` apunta a una URL que el teléfono alcance. En el dispositivo no se usa `localhost` de la PC.

Check-in, llamada y soporte muestran la espera y consultan cada 3 segundos.

## Mobile

`appId`: `com.intelekia.miaumiau.repartidores`. `appName`: `Miau Miau Repartidores`. `webDir`: `www`.

`scripts/sync-web.mjs` copia `../front/dist` a `www`. Scripts `sync:android`, `sync:ios`, `android` e `ios`, como en car-advisor. Se agregan los proyectos Android e iOS.

El allowlist de CORS del backend incluye `capacitor://localhost` y `http://localhost`.

## Pruebas

El backend ya prueba servicios con Jest y modelos simulados. Las reglas de este módulo se prueban así, sin una base de datos de test nueva:

- Check-in que no queda `validada` hasta que la notificación vigente está leída.
- Cambiar la carga cancela la solicitud anterior.
- La lista no incluye teléfono ni código.
- Código incorrecto no devuelve el código.
- Mixto que no cuadra, foto ausente y stock de más se rechazan.
- Entregar suma 10 puntos y desbloquea el logro que corresponda.
- `no_entregado` exige la llamada atendida y no suma puntos.
- Caja sin foto se rechaza. Después de `cerrada`, la lista de pedidos sigue disponible.

En el navegador, contra el backend local: login, espera real del check-in (marcando la notificación leída por el endpoint de oficina), pedido, código, foto, entrega, estadísticas, logros y vuelta al login con token vencido.

En la app: `npm run sync` deja `front/dist` en `mobile/www`, la cámara abre en el comprobante y la API no apunta a `localhost` de la PC.

## Fuera de alcance

Escáner QR, envío del código por WhatsApp, pantalla nueva de oficina y push notifications.
