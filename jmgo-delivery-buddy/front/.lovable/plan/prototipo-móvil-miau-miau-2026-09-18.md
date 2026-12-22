# Prototipo móvil Miau Miau

## Objetivo
Reconstruir fielmente el board adjunto como una app móvil navegable para repartidores, usando únicamente datos simulados y estado local.

## Implementación
1. Extraer del material adjunto el logotipo, mascota, producto e ilustración de soporte; definir la paleta naranja, tipografía Nunito Sans, radios, sombras y dimensiones móviles.
2. Crear el marco móvil compartido, encabezados y navegación inferior fija de cuatro elementos.
3. Construir las rutas solicitadas: bienvenida, login, pedidos, detalle, scanner, entrega finalizada, soporte, perfil, estadísticas y logros.
4. Añadir el flujo local completo: login simulado, modal de Call Center, detección QR, entrega de #1032, actualización 5→4 pendientes, 12→13 completados y 320→330 puntos.
5. Incorporar las microinteracciones indicadas: feedback táctil, toast, línea de escaneo, confetti y conteo de puntos.
6. Comparar visualmente las pantallas clave a 390 × 844 px contra las referencias y ajustar proporciones, espaciado, colores y navegación.

## Límites
- Sin backend, autenticación real, llamadas, cámara, mapas ni base de datos.
- La app permanecerá centrada con máximo 430 px en escritorio y ocupará toda la pantalla en móvil.
- Se mantendrá exactamente la navegación inferior: Pedidos, Escanear, Soporte y Perfil.

## Detalles técnicos
- React 19, TanStack Router y Tailwind CSS v4.
- Estado compartido en memoria para pedidos y puntos.
- Assets adjuntos servidos desde el almacenamiento de assets del proyecto.
- Metadatos únicos por cada ruta pública.
