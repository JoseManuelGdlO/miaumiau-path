# Call Center

Fecha: 2026-10-07

El panel `catmate-control-center` gana un módulo Call Center. El backend `miaumiau-back` expone `/api/call-center`. La app `jmgo-delivery-buddy` no se modifica: sigue esperando a que su notificación quede leída.

Esto reemplaza, para la oficina, la frase del spec del 2026-10-06 que decía que la oficina no gana pantalla. Atender sigue siendo dejar la notificación leída. La jornada pasa a `validada` en el poll de la app, no en este módulo.

## Decisiones

- Un permiso, `operar_call_center`, abre la cola, los cambios de estado y la reasignación. Quien tiene `*` también entra.
- El check-in se ve (repartidor, productos, cantidades, precios, extra) y se aprueba. No hay rechazo. Si la carga está mal, el repartidor la corrige y vuelve a pedir validación, como ya hace la app.
- Aprobar marca la notificación leída y no toca la jornada.
- Llamada y soporte muestran cliente, teléfono, dirección, pedido, repartidor y motivo. Atender marca la notificación leída. La nota es opcional.
- La nota con pedido se agrega al final de `pedidos.notas`. Sin pedido, queda en `datos.nota` de la notificación.
- Los pedidos del día son los `RutaPedido` de hoy. Se puede cambiar el estado con las mismas transiciones que la pantalla Pedidos, y reasignar.
- Reasignar vale para un repartidor de la misma ciudad cuyo estado no sea `inactivo`. Si no tiene ruta hoy, se crea. Un pedido `entregado`, `no_entregado` o `cancelado` no se mueve.
- El código de entrega no sale en esta API. El teléfono del cliente no entra en `/api/app-repartidor`.

## Arquitectura

Tres piezas:

1. **Backend.** `/api/call-center` en `miaumiau-back`, con `authenticateToken` y `requireSuperAdminOrPermission('operar_call_center')`. Lee notificaciones de la app, cargas de jornada y rutas del día. Escribe la notificación, la nota, el estado del pedido y el `RutaPedido`.
2. **Panel.** Ruta `/dashboard/call-center` en `catmate-control-center`. Habla solo con ese módulo. Pedidos, Rutas y Notificaciones se quedan.
3. **App.** Sin cambios. Consulta `GET /api/app-repartidor/solicitudes/:id` cada 3 segundos.

El día, sin filtro de ciudad, es la fecha de calendario de `America/Mexico_City`. Con `ciudadId`, es la fecha en `City.timezone` de esa ciudad. Si la ciudad no tiene zona, `America/Mexico_City`.

## Permiso

Seeder nuevo en `miaumiau-back` que inserta el permiso si no existe:

- `nombre`: `operar_call_center`
- `categoria`: `call_center`
- `descripcion`: Operar la cola de la app y los pedidos del día
- `tipo`: `escritura`

En el panel, `SECTION_PERMISSIONS.callCenter.base` es `operar_call_center`. El menú muestra Call Center cuando el usuario tiene ese permiso o `*`.

## Pantalla

Una ruta, `/dashboard/call-center`, con lista y detalle como Pedidos.

**Cola.** Solicitudes abiertas: check-in, llamada al cliente y soporte. Cada fila muestra tipo, repartidor y hora, y el número de pedido si existe.

- Check-in: líneas de carga y botón Aprobar.
- Llamada o soporte: cliente, teléfono, dirección, pedido, repartidor y motivo. Texto de nota opcional y botón Atendido. El teléfono abre el marcador del navegador. Sin pedido, se ve repartidor y motivo.

El teléfono mostrado es `telefono_referencia` del pedido si trae texto. Si no, `cliente.telefono`.

La cola y los pedidos del día se vuelven a pedir cada 5 segundos. Un detalle abierto no se cierra al refrescar. Si el refresco falla, se conservan los datos en pantalla y se reintenta al ciclo siguiente.

**Pedidos del día.** Filtro por ciudad y por repartidor. Cada fila muestra pedido, cliente, teléfono, dirección, estado y repartidor. Acciones: las transiciones de estado de la tabla de abajo, y Reasignar. Reasignar pide `GET /repartidores?ciudadId=` con la ciudad de la ruta de ese pedido, no con el filtro de la página.

## API

Todas exigen token de oficina y `operar_call_center`. Ninguna respuesta incluye `codigo_entrega`.

| Método y ruta | Hace |
| --- | --- |
| `GET /solicitudes` | Abiertas: `datos.tipo` en `check_in`, `llamada_cliente`, `soporte`; `leida` falso; `estado_solicitud` distinto de `cancelada` |
| `GET /solicitudes/:id` | Detalle. Check-in incluye las líneas. Llamada y soporte incluyen cliente, teléfono, dirección, pedido y motivo |
| `POST /solicitudes/:id/aprobar` | Solo check-in vigente. Marca `leida`. No cambia la jornada |
| `POST /solicitudes/:id/atender` | Llamada o soporte. Cuerpo `{ nota? }`. Marca `leida` y guarda la nota |
| `GET /pedidos` | `RutaPedido` de hoy. Query `ciudadId` y `repartidorId`, ambas opcionales |
| `PATCH /pedidos/:id/estado` | Cuerpo `{ estado }`. Aplica una transición de la tabla |
| `GET /repartidores` | Query `ciudadId`. Repartidores de esa ciudad con estado distinto de `inactivo` |
| `POST /pedidos/:id/reasignar` | Cuerpo `{ fkid_repartidor }`. Mueve el pedido de ruta |

### Aprobar

La notificación es de tipo `check_in`, no está leída, `estado_solicitud` es `abierta`, y la jornada en `esperando_call_center` apunta a esa notificación (`fkid_notificacion`). Si no, 409. Si cumple, `leida = true`. La app, en su poll, valida la jornada.

### Atender

La notificación es `llamada_cliente` o `soporte`, no está leída y `estado_solicitud` es `abierta`. Si no, 409.

`nota` ausente, vacía o solo espacios no se guarda. Con texto, se recorta.

Si hay `pedido_id`, la línea es un salto de línea más `[Call Center AAAA-MM-DD HH:mm] ` y la nota. La hora es la de la ciudad del pedido, o `America/Mexico_City`. Se concatena a `pedidos.notas` sin borrar lo anterior. Si `notas` era null, la línea queda sola, sin salto inicial. Si el resultado pasa de 1000 caracteres, 422 y la notificación sigue sin leer. Notificación y nota se escriben en la misma transacción.

Si no hay pedido, `datos.nota` recibe el texto, también con tope de 1000 caracteres.

Atender no exige que la llamada haya ocurrido dentro del sistema. No desbloquea por sí solo un `no_entregado` de la app más allá de lo que ya hace dejar la notificación leída.

### Estado

Se usan los métodos de `Pedido`: `confirmar`, `preparar`, `enviar`, `entregar`, `noEntregar`, `cancelar`. No se crea cobro, no se piden fotos y no se suman puntos.

| Desde | Hacia |
| --- | --- |
| `pendiente` | `confirmado`, `no_entregado`, `cancelado` |
| `confirmado` | `en_preparacion`, `no_entregado`, `cancelado` |
| `en_preparacion` | `en_camino`, `cancelado` |
| `en_camino` | `entregado`, `no_entregado`, `cancelado` |
| `no_entregado` | `entregado` |

Cualquier otro par responde 422. `cancelado` y `entregado` no salen de ese estado por aquí.

La app arma su lista con `rutas_pedidos.estado_entrega`, no con `pedidos.estado`. Por eso estos tres cierres también mueven la fila de ruta:

- `entregado`: `estado_entrega = entregado` y `fecha_entrega_real` ahora.
- `no_entregado`: `estado_entrega = fallido` y `fecha_entrega_real` ahora. No exige llamada atendida.
- `cancelado`: `estado_entrega = fallido`. En la app se ve como no entregado. En el panel sigue como cancelado.

`confirmado`, `en_preparacion` y `en_camino` solo cambian `pedidos.estado`.

### Reasignar

El pedido tiene que estar en una ruta de hoy y su estado no puede ser `entregado`, `no_entregado` ni `cancelado`. Si lo es, 409.

El repartidor destino existe, su `fkid_ciudad` es el `fkid_ciudad` de la ruta actual, y su estado es `activo`, `disponible`, `ocupado` o `en_ruta`. Otra ciudad, inexistente o `inactivo`: 403. El mismo repartidor de la ruta actual: 422.

Se reutiliza la ruta de ese repartidor, esa ciudad y esa fecha cuyo estado no sea `cancelada`. Si hay varias, la de menor `id`. Si no hay, se crea una `planificada` con `nombre_ruta` `Call Center AAAA-MM-DD` más el nombre del repartidor, recortado a 100 caracteres, totales en cero y la ciudad de la ruta origen.

El `RutaPedido` cambia de `fkid_ruta`. Conserva latitud, longitud, link y `codigo_entrega`. `orden_entrega` pasa a ser el máximo de la ruta destino más uno. Si esa ruta no tiene pedidos, el orden es 1. `estado_entrega` vuelve a `pendiente`. `llego_en` y `codigo_validado_en` quedan null. `pedidos.estado` no cambia. `total_pedidos` baja en la ruta origen y sube en la destino.

El repartidor nuevo ve el pedido cuando su jornada de hoy está `validada` o `cerrada`. Este módulo no valida esa jornada.

## Errores

- **401.** Token de oficina ausente, inválido o vencido. El panel vuelve al login.
- **403.** Sin `operar_call_center`. Reasignar a otra ciudad, a un repartidor que no existe o a uno `inactivo`.
- **404.** Solicitud o pedido que no existe.
- **409.** Aprobar un check-in cancelado o que ya no es el vigente. Atender una solicitud ya leída o cancelada. Reasignar un pedido `entregado`, `no_entregado` o `cancelado`.
- **422.** Nota que pasa de 1000 caracteres. Estado fuera de la tabla. Reasignar al mismo repartidor.

Un fallo en el panel muestra un toast con el mensaje y deja el detalle abierto. Un 409 refresca la cola.

## Pruebas

Jest en `miaumiau-back`, con modelos simulados, sobre el servicio de call center:

- Aprobar un check-in deja la notificación leída y la jornada en `esperando_call_center`.
- Aprobar un check-in cancelado o no vigente responde 409.
- Atender una llamada deja la notificación leída y agrega la nota al final de `pedidos.notas`.
- Un soporte sin pedido guarda la nota en `datos.nota`.
- Una nota que supera 1000 caracteres responde 422 y no marca leída.
- Reasignar mueve el `RutaPedido`, conserva `codigo_entrega`, pone `estado_entrega` en `pendiente`, limpia `llego_en` y `codigo_validado_en`, y crea la ruta si no hay una hoy.
- Reasignar `entregado`, `no_entregado` o `cancelado` responde 409. Otra ciudad o `inactivo` responde 403. El mismo repartidor responde 422.
- `entregado` pone `estado_entrega` en `entregado`. `no_entregado` y `cancelado` lo ponen en `fallido`. Un par de estados fuera de la tabla responde 422. Esos cambios no crean cobro ni puntos.

El panel no tiene suite. En el navegador, contra el backend local: usuario con `operar_call_center`, cola visible, aprobar un check-in y ver que la app sigue, atender una llamada con nota, cambiar un estado y reasignar. Sin el permiso, el menú no aparece. Un 401 vuelve al login.

## Fuera de alcance

Rechazar un check-in, enviar el código por WhatsApp, push, cambiar la app, y cobrar o sumar puntos desde esta pantalla.
