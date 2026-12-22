# Miau Miau Deliveries

# MIAU MIAU — APP MÓVIL PARA REPARTIDORES

## INSTRUCCIÓN PRINCIPAL — LEER ANTES DE GENERAR

Voy a adjuntar imágenes y assets visuales de Miau Miau.

ESTOS ARCHIVOS SON LA FUENTE DE VERDAD VISUAL DEL PROYECTO.

No quiero que diseñes una aplicación desde cero según tu interpretación.

Quiero que construyas el frontend basándote directamente en las referencias visuales adjuntas.

### ARCHIVOS ADJUNTOS

Encontrarás dos tipos de referencias:

**1. BRANDING / PORTADA ORIGINAL DE MIAU MIAU**

Utilízala para obtener:

* personalidad de marca
* naranja corporativo
* logotipo
* mascota/gato
* huellas
* estilo gráfico
* tono divertido y amigable

**2. BOARD DE DISEÑO DE LA APP**

Esta imagen contiene las pantallas que quiero implementar.

Úsala como REFERENCIA VISUAL PRINCIPAL para:

* composición
* layout
* proporciones
* cards
* navegación
* headers
* botones
* iconografía
* tamaños
* espacios
* bordes
* jerarquía
* colores
* estados
* gamificación

NO insertes el board completo como una imagen dentro de la aplicación.

Debes RECONSTRUIR sus interfaces mediante React/Tailwind y utilizar los assets individuales disponibles cuando corresponda.

---

# REGLA DE PRIORIDAD

En caso de conflicto entre este prompt y las imágenes:

1. Referencia visual de las pantallas
2. Assets originales de Miau Miau
3. Este documento
4. Tus decisiones automáticas de diseño

La referencia visual tiene prioridad.

NO cambies el estilo porque consideres que otro diseño es mejor.

El objetivo es reproducir el concepto aprobado.

---

# RESTRICCIONES ABSOLUTAS

NO crear un dashboard de escritorio.

NO utilizar sidebar.

NO convertirlo en un SaaS administrativo.

NO utilizar colores azules o morados como colores principales.

NO utilizar gradientes genéricos de aplicaciones SaaS.

NO sustituir el naranja de Miau Miau por otro color.

NO utilizar imágenes genéricas de gatos cuando exista un asset proporcionado.

NO inventar otro logotipo.

NO cambiar la navegación inferior.

NO crear backend.

NO crear Supabase.

NO crear Firebase.

NO crear APIs.

NO implementar autenticación real.

NO implementar llamadas reales.

NO implementar mapas reales.

NO implementar una cámara real en esta primera versión.

NO implementar una base de datos.

TODO debe funcionar con mock data y estado local.

---

# OBJETIVO

Construir un prototipo frontend completamente navegable de una APP MÓVIL para repartidores de Miau Miau.

El repartidor debe poder:

* iniciar sesión de manera simulada
* consultar pedidos pendientes
* consultar pedidos completados
* abrir un pedido
* consultar información del cliente
* consultar productos
* solicitar que Call Center llame al cliente
* indicar que llegó al domicilio
* simular el escaneo de un QR
* completar una entrega
* recibir puntos
* consultar historial
* consultar estadísticas
* consultar logros
* consultar sus puntos acumulados

La experiencia debe sentirse como una app real instalada en un teléfono.

---

# MOBILE FIRST — OBLIGATORIO

Diseñar primero para:

390 × 844 px aproximadamente.

Utilizar:

width: 100%
max-width: 430px

En desktop:

NO expandir la interfaz.

Mostrar la aplicación centrada simulando el viewport de un smartphone.

En móvil:

ocupar toda la pantalla.

Bottom Navigation fija.

Headers sticky cuando corresponda.

---

# DESIGN SYSTEM

Extraer la identidad visual directamente de los assets proporcionados.

## PALETA

Utilizar aproximadamente:

Primary Orange:
#FF6A00 / #FF7000

Orange Light:
#FFA94D

White:
#FFFFFF

Background:
#F7F7F7

Dark:
#252525

Muted:
#707070

Success:
#22C55E

El naranja debe dominar la experiencia.

---

# FORMAS

Utilizar:

border-radius entre 14px y 22px para cards.

Botones principales:
border-radius entre 14px y 18px.

Cards:
blancas sobre fondo gris extremadamente claro.

Sombras:
muy suaves.

NO utilizar sombras pesadas.

---

# TIPOGRAFÍA

Utilizar una fuente moderna, redondeada y amigable.

Preferencia:

Nunito Sans

Alternativa:

Inter

Los títulos importantes deben tener bastante peso.

La aplicación debe sentirse divertida pero profesional.

---

# ASSETS

UTILIZA los assets proporcionados.

Especialmente:

* logo Miau Miau
* gato/mascota
* fotografías/productos proporcionados
* elementos visuales de marca

Para iconos funcionales utilizar Lucide Icons.

Los iconos deben ser:

* simples
* outline
* consistentes
* aproximadamente 20–24 px

---

# NAVEGACIÓN GLOBAL

La navegación inferior debe mantenerse durante toda la aplicación.

EXACTAMENTE cuatro elementos:

[Pedidos] [Escanear] [Soporte] [Perfil]

Iconos sugeridos:

ClipboardList
QrCode
Headphones
UserRound

Elemento activo:
naranja.

Elemento inactivo:
gris.

Bottom navigation:

* fondo blanco
* borde superior sutil
* icono arriba
* label debajo

NO cambiar esta estructura.

---

# 01 — SPLASH / BIENVENIDA

REPRODUCIR LA PANTALLA 1 DE LA REFERENCIA.

Fondo completamente naranja.

Logo Miau Miau blanco en la zona superior.

Utilizar el gato proporcionado como protagonista visual.

El gato debe ocupar aproximadamente la zona central/inferior.

Agregar huellas como decoración de fondo con baja opacidad.

Texto grande:

¡Hola
Repartidor!

Texto secundario:

Juntos llevamos más
michis felices 🐾

Botón blanco grande inferior:

Iniciar sesión →

Footer pequeño:

Miau-Miau siempre contigo

No agregar elementos adicionales.

---

# 02 — LOGIN

REPRODUCIR LA PANTALLA DE LOGIN DE LA REFERENCIA.

Fondo blanco.

Logo Miau Miau naranja arriba.

Huellas extremadamente sutiles.

Título:

Bienvenido de nuevo

Texto:

Inicia sesión para continuar

Inputs:

Usuario

Contraseña

Datos mock:

[repartidor@miau-miau.com](mailto:repartidor@miau-miau.com)

••••••••

Checkbox:

Recordar mi sesión

Botón naranja:

Entrar

Link:

¿Olvidaste tu contraseña?

Al presionar Entrar navegar directamente a Pedidos.

NO autenticación real.

---

# 03 — PEDIDOS PENDIENTES

Esta es una de las pantallas MÁS IMPORTANTES.

REPRODUCIR CON ALTA FIDELIDAD LA PANTALLA 3 DEL BOARD.

HEADER NARANJA.

Mostrar:

Hola, Carlos 👋

Que tengas un gran día

Icono de notificaciones arriba a la derecha.

Debajo colocar una card/contenedor blanco.

Tabs:

Pendientes   [5]

Completados  [12]

Pendientes activo:
naranja.

Lista vertical.

PEDIDO 1:

#1032
María González

📍 Av. Universidad 123
Fracc. Lomas

◷ 10:00 - 11:00

Botón circular naranja con chevron derecho.

PEDIDO 2:

#1033
Luis Ramírez

Calle Pino 456
Col. Jardines

11:00 - 12:00

PEDIDO 3:

#1034
Ana Torres

Blvd. Durango 789
Col. Centro

12:00 - 13:00

Las cards deben parecerse a las de la referencia:

blancas
redondeadas
compactas
sombra mínima
información claramente jerarquizada.

---

# 04 — DETALLE DEL PEDIDO

REPRODUCIR PANTALLA 4.

Header naranja:

← Detalle de pedido

Card principal:

Pedido #1032

Badge:

En ruta

CLIENTE

María González

Teléfono:

618 123 4567

DIRECCIÓN

Av. Universidad 123
Fracc. Lomas
Durango, Dgo.

Botón outline:

Abrir en mapas

---

## PRODUCTOS

Card blanca.

UTILIZAR EL ASSET DEL PRODUCTO MIAU MIAU SI ESTÁ DISPONIBLE.

Arena Miau-Miau
Saco 20 kg

x2

---

## NOTAS

Notas de entrega

"Tocar la puerta gris. Si no hay respuesta, llamar al cliente."

---

## ACCIONES

En la parte inferior:

BOTÓN OUTLINE:

☎ Solicitar llamada al cliente

BOTÓN PRIMARY:

Ya estoy en el domicilio

El segundo debe ser visualmente dominante.

---

# 05 — SOLICITAR LLAMADA

Cuando presione:

Solicitar llamada al cliente

NO navegar a otra página.

Mostrar overlay oscuro.

Abrir modal blanco centrado.

Icono circular de teléfono naranja.

Título:

¿Solicitar llamada?

Texto:

El Call Center recibirá una solicitud para contactar a María González.

Botones:

Cancelar

Solicitar llamada

Al confirmar:

cerrar modal.

Mostrar toast:

✓ Solicitud enviada al Call Center

Todo simulado.

---

# 06 — ESCANEAR QR

Al seleccionar:

"Ya estoy en el domicilio"

abrir:

/scanner

REPRODUCIR LA PANTALLA QR DEL BOARD.

Debe verse radicalmente diferente a una página normal.

Simular una cámara.

Fondo:
fotografía oscurecida/desenfocada.

Overlay negro semitransparente.

Header:

← Escanear código QR

Texto:

Escanea el código QR del cliente
para finalizar la entrega

En el centro:

CUADRO DE ESCANEO.

Las cuatro esquinas deben ser naranjas.

Dentro mostrar un QR mock.

Debajo:

Linterna

Galería

Texto:

Coloca el código QR
en el recuadro

Botón inferior:

Ingresar código manualmente

---

## SIMULACIÓN QR

NO acceder realmente a la cámara.

Al tocar el QR:

mostrar durante aproximadamente 800 ms:

"Detectando código..."

Después:

"QR válido ✓"

Después navegar automáticamente a:

/delivery-success

---

# 07 — ENTREGA FINALIZADA

REPRODUCIR PANTALLA 7.

Esta pantalla debe sentirse MUY SATISFACTORIA.

Icono circular naranja grande:

✓

Agregar confetti pequeño alrededor.

Título:

¡Entrega finalizada!

Pedido #1032

Texto:

¡Buen trabajo!

Has ganado

CARD DESTACADA:

⭐ +10 puntos

Texto:

María González ya recibió su pedido.

Botón naranja:

Ver siguiente pedido

Botón outline:

Volver a pedidos

---

# REGLA FUNCIONAL DE ENTREGA

ANTES:

pendingOrders = 5
completedOrders = 12
points = 320

DESPUÉS DE COMPLETAR #1032:

pendingOrders = 4
completedOrders = 13
points = 330

Mover #1032 de pendientes a completados.

Todo utilizando estado local.

La interfaz DEBE actualizarse visualmente.

---

# 08 — PEDIDOS COMPLETADOS

Reproducir pantalla 8.

Header naranja:

Mis pedidos

Tabs:

Pendientes [4]
Completados [13]

Completados seleccionado.

Secciones:

HOY

#1032
María González
10:15

Entregado

⭐ +10 pts

#1031
Luis Ramírez
11:20

Entregado

⭐ +10 pts

#1030
Ana Torres
12:05

Entregado

⭐ +10 pts

AYER

#1028
Pedro Sánchez
16:30

Entregado

⭐ +10 pts

Utilizar badge verde para:

Entregado

---

# 09 — SOPORTE

REPRODUCIR PANTALLA 9.

Header naranja:

Soporte

Utilizar ilustración amigable relacionada con Call Center.

Título:

¿Necesitas ayuda?

Texto:

Podemos contactarnos con el cliente por ti.

Botón naranja:

☎ Pedir que llamen al cliente

Opciones:

Reportar incidencia >

Cliente no localizado >

Otro problema >

Utilizar cards/rows blancos.

---

# 10 — PERFIL

REPRODUCIR PANTALLA 10.

Header naranja:

Mi perfil

Avatar circular.

Carlos Ramírez

Repartidor

CARD PRINCIPAL:

⭐

Puntos acumulados

330 pts

Esta card debe destacar visualmente.

Opciones:

Mis estadísticas >

Historial de pedidos >

Mis logros >

Notificaciones >

Cerrar sesión >

---

# 11 — MIS ESTADÍSTICAS

REPRODUCIR LA PANTALLA DEL BOARD.

Header:

← Mis estadísticas

Selector:

Esta semana

Cuatro cards:

Entregas de hoy
5

Entregas esta semana
24

Entregas este mes
86

Puntos
330

META DIARIA

5 / 8 entregas

Progress bar naranja:
62.5%

Mensaje:

¡Vas muy bien!

Te faltan 3 entregas para completar tu meta de hoy.

Agregar el pequeño elemento visual del gato en la parte inferior, siguiendo la referencia.

---

# 12 — MIS LOGROS

REPRODUCIR LA PANTALLA DEL BOARD.

Header:

← Mis logros

LISTA:

🏆 Primera entrega
Completa tu primera entrega.
✓

⚡ Ruta rápida
Completa 5 entregas en un día.
✓

⭐ 100 puntos
Alcanza tus primeros 100 puntos.
✓

🔒 Racha de entregas
Completa entregas durante 5 días consecutivos.

🔒 Héroe Miau Miau
Completa 100 entregas.

Los logros completados deben tener:

check verde.

Los bloqueados:

candado gris.

---

# MICROINTERACCIONES

Implementar solamente animaciones sutiles.

Botones:
scale 0.98 al presionar.

Cards:
feedback táctil/hover muy ligero.

Entrega completada:
confetti.

Puntos:
animación count-up:

320 → 330

Toast:
slide/fade.

Tabs:
transición suave.

Scanner:
línea naranja vertical animada dentro del marco QR.

NO exagerar animaciones.

---

# MOCK DATA

Crear estructura local:

driver:
Carlos Ramírez
320 points iniciales

orders:
#1032 María González
#1033 Luis Ramírez
#1034 Ana Torres
#1035 Pedro Sánchez
#1036 Sofía Hernández

Agregar pedidos completados suficientes para mostrar historial.

---

# COMPONENTES

Crear componentes reutilizables:

MobileLayout

TopHeader

BottomNavigation

OrderCard

StatusBadge

PointsCard

ProgressCard

AchievementCard

ProductCard

CallCenterModal

QRScannerMock

SuccessScreen

StatCard

---

# RUTAS

/

/login

/orders

/orders/:id

/scanner

/delivery-success

/support

/profile

/profile/stats

/profile/achievements

---

# CRITERIOS DE ACEPTACIÓN VISUAL

Antes de considerar terminado el trabajo compara tu implementación contra las imágenes proporcionadas.

Verifica explícitamente:

□ ¿El naranja coincide visualmente con Miau Miau?

□ ¿Se utilizó el logo proporcionado?

□ ¿Se utilizó el gato/mascota proporcionado donde corresponde?

□ ¿Las pantallas mantienen las proporciones de la referencia?

□ ¿Pedidos se parece a la referencia?

□ ¿Detalle se parece a la referencia?

□ ¿Scanner se parece a la referencia?

□ ¿Entrega finalizada se parece a la referencia?

□ ¿Soporte se parece a la referencia?

□ ¿Perfil se parece a la referencia?

□ ¿Estadísticas se parece a la referencia?

□ ¿Logros se parece a la referencia?

□ ¿La bottom navigation coincide con la referencia?

□ ¿Los botones tienen tamaños y radios similares?

□ ¿Las cards tienen espaciado y jerarquía similares?

Si alguno de estos puntos no coincide:

AJUSTARLO ANTES DE DAR POR TERMINADO EL PROTOTIPO.

---

# ORDEN DE IMPLEMENTACIÓN

No improvises nuevas pantallas.

Construye exactamente en este orden:

1. Design System
2. MobileLayout
3. BottomNavigation
4. Splash
5. Login
6. Pedidos
7. Detalle del pedido
8. Modal Call Center
9. Scanner
10. Entrega finalizada
11. Pedidos completados
12. Soporte
13. Perfil
14. Estadísticas
15. Logros
16. Interacciones
17. Revisión visual contra las referencias

---

# RESULTADO ESPERADO

Quiero poder abrir el prototipo frente al cliente y ejecutar:

SPLASH
↓
LOGIN
↓
PEDIDOS
↓
MARÍA GONZÁLEZ
↓
DETALLE
↓
SOLICITAR LLAMADA
↓
CONFIRMACIÓN CALL CENTER
↓
YA ESTOY EN EL DOMICILIO
↓
ESCANEAR QR
↓
QR VÁLIDO
↓
ENTREGA FINALIZADA
↓
+10 PUNTOS
↓
PEDIDOS: 5 → 4
↓
COMPLETADOS: 12 → 13
↓
PERFIL
↓
PUNTOS: 320 → 330

Este flujo debe funcionar completamente sin backend.

## ÚLTIMA INSTRUCCIÓN

NO rediseñes las referencias.

NO las uses solamente como "inspiración".

RECONSTRUYE SU LENGUAJE VISUAL CON LA MAYOR FIDELIDAD POSIBLE UTILIZANDO LOS ASSETS ADJUNTOS.

Primero fidelidad visual.

Segundo funcionalidad.

Tercero mejoras propias.

Si una mejora propia cambia significativamente el diseño de referencia, NO LA HAGAS.
 la primera imagen "ChatGPT Image Sep 18, 2026, 01_35_06 PM.png" es branding y la segunda board de UI

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://jmgo-delivery-buddy.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/0f741711-1371-4853-8faa-22032a0c071e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
