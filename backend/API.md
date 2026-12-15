# Contrato de la API · DEVORA

Base: `http://localhost:3000/api` · Formato: JSON · Codificación: UTF-8

## Formato de errores

Todos los errores responden con el mismo cuerpo. El frontend puede mostrar `mensaje` directamente al usuario.

```json
{
  "codigo": "DATOS_INVALIDOS",
  "mensaje": "Agrega al menos un producto antes de confirmar.",
  "detalles": [{ "campo": "items", "mensaje": "Agrega al menos un producto antes de confirmar." }]
}
```

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS`, `JSON_INVALIDO` | Faltan datos, formato incorrecto o fuera de rango. `detalles` indica cada campo. |
| 404 | `NO_ENCONTRADO`, `RUTA_NO_ENCONTRADA` | La mesa, producto, comensal, pedido o ruta no existe. |
| 409 | `MESA_CERRADA`, `PRODUCTO_NO_DISPONIBLE`, `COMENSAL_OTRA_MESA`, `PEDIDO_CERRADO`, `TRANSICION_INVALIDA`, `CANTIDAD_MAXIMA`, `CONFLICTO_CONCURRENCIA` | La solicitud es correcta pero choca con el estado actual. |
| 501 | `NO_DISPONIBLE` | Función prevista para un incremento posterior (pagos, llamar al mesero). |
| 503 | `SERVICIO_NO_DISPONIBLE` | La base de datos no responde. Se puede reintentar en unos segundos; el resto de la API sigue funcionando. |
| 500 | `ERROR_INTERNO` | Error inesperado del servidor (se registra en la consola, sin mostrar detalles internos). |

---

## Salud

### `GET /api/salud`
Comprueba el servidor **y** la base de datos.
```json
{ "estado": "ok", "baseDatos": "ok", "fuenteDatos": "mysql", "hora": "2026-11-16T14:05:00.000Z" }
```
Si la base de datos no responde: `503`
```json
{ "estado": "degradado", "baseDatos": "sin_conexion", "fuenteDatos": "mysql", "hora": "2026-11-16T14:05:00.000Z" }
```

## Mesas

### `GET /api/mesas`
Lista todas las mesas (para el filtro del panel).
```json
[{ "id": "01", "nombre": "Mesa 01", "estado": "abierta" }, { "id": "08", "nombre": "Mesa 08", "estado": "cerrada" }]
```

### `GET /api/mesas/:id`
```json
{ "id": "01", "nombre": "Mesa 01", "estado": "abierta" }
```
`404` si la mesa no existe. El `id` es el código que va en el QR (`?mesa=01`).

### `GET /api/mesas/:id/pedidos`
Igual que `GET /api/pedidos?mesaId=:id`.

## Menú

### `GET /api/productos`
Parámetros opcionales: `categoria=Bebidas`, `disponibles=true` (oculta los agotados).
```json
[
  {
    "id": 1,
    "nombre": "Silpancho",
    "descripcion": "Carne apanada, arroz, papa, huevo y salsa criolla.",
    "categoria": "Platos principales",
    "precio": 35,
    "disponible": true,
    "imagenUrl": "",
    "tiempoEstimado": 15
  }
]
```

## Comensales

### `POST /api/comensales` → `201`
```json
{ "mesaId": "01", "nombre": "Pame" }
```
Respuesta:
```json
{ "id": 1, "mesaId": "01", "nombre": "Pame", "creadoEn": "2026-11-16T14:05:10.000Z" }
```
Errores: `400` nombre de menos de 2 o más de 40 caracteres · `404` mesa inexistente · `409` mesa cerrada.

### `GET /api/comensales/:id`
Devuelve el comensal o `404`.

## Pedidos

### `POST /api/pedidos` → `201`
Encabezado opcional: `Idempotency-Key: <texto único por envío>` (por ejemplo `crypto.randomUUID()`). Si el mismo comensal repite la misma clave, responde `200` con el pedido ya creado y **no lo duplica**. La clave vale solo para ese comensal: otro comensal con la misma clave crea su propio pedido.
```json
{
  "mesaId": "01",
  "comensalId": 1,
  "items": [
    { "productoId": 1, "cantidad": 1 },
    { "productoId": 4, "cantidad": 2 }
  ]
}
```
Respuesta (encabezado `Location: /api/pedidos/1`):
```json
{
  "id": 1,
  "mesaId": "01",
  "comensalId": 1,
  "comensalNombre": "Pame",
  "estado": "recibido",
  "fecha": "2026-11-16T14:06:00.000Z",
  "actualizadoEn": "2026-11-16T14:06:00.000Z",
  "version": 1,
  "detalles": [
    { "productoId": 1, "nombre": "Silpancho", "cantidad": 1, "precio": 35, "subtotal": 35 },
    { "productoId": 4, "nombre": "Salteña de pollo", "cantidad": 2, "precio": 8, "subtotal": 16 }
  ],
  "total": 51
}
```
- Los precios y el total los calcula el servidor con el menú; cualquier precio enviado se ignora.
- Las fechas están en UTC (formato ISO 8601); el frontend las muestra en la hora local.
- `version` sube cada vez que el pedido cambia (control de concurrencia).
- Si un producto aparece dos veces en `items`, se suman las cantidades.

Errores:

| Caso | HTTP | Ejemplo de `mensaje` |
|---|---|---|
| `items` vacío (CA-02) | 400 | Agrega al menos un producto antes de confirmar. |
| Cantidad 0, negativa, decimal o mayor a 20 | 400 | La cantidad debe ser un número entero entre 1 y 20. |
| Producto inexistente | 404 | El producto 999 no existe en el menú. |
| Producto agotado | 409 | «Helado de canela» ya no está disponible. Quítalo de tu pedido o elige otro producto. |
| Mesa cerrada | 409 | La Mesa 08 está cerrada y no recibe pedidos. Pide ayuda al personal. |
| Comensal de otra mesa | 409 | El comensal no pertenece a esta mesa. Vuelve a escanear el QR de tu mesa. |

### `GET /api/pedidos/:id`
Devuelve el pedido (mismo formato) o `404`.

### `GET /api/pedidos`
Para el panel del restaurante. Parámetros opcionales: `mesaId=05`, `estado=recibido`. Ordenados del más reciente al más antiguo; cada pedido trae `comensalNombre`, `detalles` y `total`.

### `POST /api/pedidos/:id/items` → `200`
Agrega productos a un pedido existente; si el producto ya estaba, suma la cantidad y recalcula el total. Si dos solicitudes agregan productos al mismo tiempo, el servidor las aplica una detrás de otra y no se pierde ninguna.
```json
{ "items": [{ "productoId": 5, "cantidad": 1 }] }
```
`409 PEDIDO_CERRADO` si el pedido ya está `listo`, `entregado` o `cancelado`.

**Reintentos seguros:** acepta el encabezado `Idempotency-Key` (igual que `POST /api/pedidos`). Si el celular reenvía la misma solicitud con la misma clave (doble toque o corte de red), responde lo mismo que la primera vez y no vuelve a sumar. Si la primera falló, el reintento se procesa de nuevo. Las claves de este endpoint se recuerdan 10 minutos en memoria. **Recomendado para el frontend:** generar una clave nueva por cada acción del usuario (por ejemplo `crypto.randomUUID()`) y reutilizarla solo al reintentar esa misma acción.

### `PATCH /api/pedidos/:id/estado` → `200`
Para el panel del restaurante.
```json
{ "estado": "en_preparacion" }
```
**Segundo parcial:** solo admite `{ "estado": "cancelado" }` y solo si la cocina no empezó ningún detalle. El estado del pedido ahora se calcula desde sus detalles (lo avanzan cocina y mesero). Cualquier otro cambio responde `409 TRANSICION_INVALIDA`.

## Cocina (segundo parcial)

Cada detalle de un pedido trae ahora `detalleId` y `estado` (`pendiente`, `en_preparacion`, `listo`, `recogido`, `entregado`, `cancelado`). `POST /api/pedidos/:id/items` responde `409 PEDIDO_CERRADO` si la cocina ya empezó algún detalle.

Estado del pedido calculado: todos cancelados → `cancelado`; todos entregados → `entregado`; todos listos o más → `listo`; alguno empezó → `en_preparacion`; si no → `recibido`.

### `GET /api/cocina/cola`
Detalles en `pendiente`, `en_preparacion` o `listo`, del más antiguo al más nuevo. Sin importes.
```json
[
  { "detalleId": 1, "pedidoId": 1, "mesaId": "05", "comensalId": 1, "comensalNombre": "Pame",
    "productoId": 1, "nombre": "Silpancho", "cantidad": 2, "estado": "pendiente",
    "fecha": "2026-12-13T20:03:00.000Z", "actualizadoEn": "2026-12-13T20:03:00.000Z", "listoEn": null }
]
```

### `PATCH /api/cocina/detalles/:id/estado` → `200`
```json
{ "estado": "en_preparacion" }
```
Responde la línea actualizada. Solo `pendiente → en_preparacion → listo`; otro paso → `409 TRANSICION_INVALIDA`; otro valor → `400`. Repetir el estado actual responde `200` sin cambios (idempotente).

## Sesiones de mesa y meseros (segundo parcial)

Una **sesión** es la visita de un grupo a una mesa. `POST /api/comensales` la abre con el primer comensal (o lo suma a la sesión abierta) y ahora responde además `sesionId`, `modalidadPago` y `pagoDemoEstado`. Las mesas traen `capacidad` (4 por defecto).

- Al registrarse el comensal N° `capacidad`, la sesión pasa de `formando` a `completa` y se asigna el mesero activo con menos mesas (empate → menor id); con mesero queda `en_servicio`.
- Si no hay meseros activos, queda `completa` y sin mesero; el admin lo asigna a mano.
- Un comensal de una sesión cerrada no puede pedir: `409 SESION_CERRADA`.

Formato de una sesión:
```json
{ "id": 1, "mesaId": "05", "capacidad": 4, "estado": "en_servicio", "personas": 4,
  "creadaEn": "...", "confirmadaCompletaEn": "...", "cerradaEn": null,
  "mesero": { "id": 1001, "nombre": "Mesero Piloto A" }, "asignadaEn": "..." }
```

| Ruta | Qué hace | Errores |
|---|---|---|
| `GET /api/admin/mesas` | Ocupación: `[{ mesaId, nombre, estadoMesa, capacidad, sesion: {id, estado, personas, creadaEn} \| null, mesero \| null, pedidosActivos }]` | |
| `GET /api/admin/meseros` | `[{ id, nombre, activo, mesasActivas }]` | |
| `GET /api/sesiones/:id` | Una sesión | `404` |
| `PATCH /api/sesiones/:id/completar` | Confirmación manual de mesa completa; asigna mesero. Repetirla no reasigna | `404`, `409 SESION_CERRADA` |
| `PATCH /api/sesiones/:id/mesero` | Reasignar: `{ "meseroId": 1002, "motivo": "..." }` (motivo opcional, máx. 120). La asignación anterior queda `finalizada` | `400`, `404`, `409 SIN_MESERO_DISPONIBLE`, `409 SESION_CERRADA` |
| `GET /api/sesiones/:id/asignaciones` | Historial: `[{ id, meseroId, meseroNombre, origen: automatica\|manual, motivo, estado: activa\|finalizada, asignadaEn, finalizadaEn }]` | `404` |
| `PATCH /api/sesiones/:id/cerrar` | Cierra la sesión y libera al mesero | `409 PEDIDOS_PENDIENTES` si hay platos sin entregar ni cancelar |

Requieren rol `admin` (ver «Login y permisos»).

## Fuera del alcance del primer incremento

Responden `501 NO_DISPONIBLE` con un mensaje para el usuario (antes comprueban que el pedido o la mesa existan; si no, `404`):

- `POST /api/pedidos/:id/pagos`
- `GET /api/pagos/:id`
- `POST /api/mesas/:id/llamadas`

---

## Para el panel del restaurante

Cada pedido trae lo que hoy muestra la tabla del panel:

| Columna del panel | Campo de la API |
|---|---|
| Mesa | `mesaId` |
| Comensal | `comensalNombre` |
| Productos | `detalles` → `"Silpancho x1, Salteña de pollo x2"` |
| Total | `total` |

```js
const respuesta = await fetch('/api/pedidos?mesaId=05');
const pedidos = await respuesta.json();
```

## Vista del mesero (segundo parcial)

Requieren **siempre** token de mesero (también con `AUTH_REQUERIDA=false`): sin token `401`, otro rol `403`. Solo ve las mesas con asignación activa a él; tras una reasignación deja de verlas.

### `GET /api/meseros/me/mesas`
```json
[{ "sesionId": 1, "mesaId": "05", "mesaNombre": "Mesa 05", "estado": "en_servicio", "capacidad": 4, "personas": 4,
   "asignadaEn": "...", "platosListos": 1,
   "comensales": [{ "comensalId": 1, "nombre": "Pame", "total": 82, "modalidadPago": "efectivo", "pagoDemoEstado": "pendiente" }],
   "totalMesa": 117 }]
```
Los totales no cuentan líneas canceladas.

### `GET /api/meseros/me/platos-listos`
Platos `listo` o `recogido` de sus mesas, del que espera hace más tiempo al más nuevo:
`[{ detalleId, pedidoId, mesaId, sesionId, comensalId, comensalNombre, productoId, nombre, cantidad, estado, listoEn }]`

### `PATCH /api/meseros/detalles/:id/entrega`
`{ "estado": "recogido" }` o `{ "estado": "entregado" }`. Pasos: `listo → recogido → entregado` o `listo → entregado` (guarda ambas horas). Responde la línea actualizada. Idempotente. Mesa ajena → `403`; plato aún no listo o retroceso → `409 TRANSICION_INVALIDA`; otro valor → `400`.

### `PATCH /api/meseros/comensales/:id/pago-demo`
`{ "estado": "registrado_demo" }` → `{ comensalId, modalidadPago, pagoDemoEstado, pagoDemoEn, "simulado": true }`. **No mueve dinero.** Comensal de mesa ajena → `403`.

## Cuenta del comensal (segundo parcial)

### `GET /api/comensales/:id/cuenta`
La ven el propio comensal, el mesero de su mesa y el admin (otros → `403`).
```json
{ "comensalId": 1, "nombre": "Pame", "mesaId": "05", "sesionId": 1, "modalidadPago": "efectivo", "pagoDemoEstado": "pendiente",
  "pedidos": [{ "id": 1, "estado": "en_preparacion", "fecha": "...", "total": 82,
    "detalles": [{ "detalleId": 1, "productoId": 1, "nombre": "Silpancho", "cantidad": 2, "precio": 35, "subtotal": 70, "estado": "pendiente" }] }],
  "total": 82 }
```

### `PATCH /api/comensales/:id/modalidad-pago`
`{ "modalidadPago": "efectivo" }` (`sin_definir`, `efectivo`, `qr_simulado`) → `{ comensalId, modalidadPago, "simulado": true }`. Solo el propio comensal (o admin). Después de que el mesero registró el pago simulado → `409 PAGO_REGISTRADO`.


## Login y permisos (segundo parcial)

Token en `Authorization: Bearer <token>` (firmado por el servidor, vence en `AUTH_TOKEN_HORAS`, 12 h por defecto).

| Rol | Cómo obtiene el token | Rutas |
|---|---|---|
| comensal | `POST /api/comensales` ahora devuelve `token` | Menú, registro, sus pedidos (`POST /api/pedidos`, `GET /api/pedidos/:id`, `POST /api/pedidos/:id/items`, `GET /api/comensales/:id`) |
| cocina | login | `/api/cocina/*` |
| mesero | login (trae `meseroId`) | `/api/meseros/*` (siempre con token: el mesero se identifica por él) y la cuenta de los comensales de sus mesas |
| admin | login | todo: `/api/admin/*`, `/api/sesiones/*`, `/api/cocina/*`, `GET /api/pedidos`, `GET /api/mesas/:id/pedidos`, `PATCH /api/pedidos/:id/estado` |

### `POST /api/auth/login`
```json
{ "usuario": "cocina", "clave": "demo-cocina" }
```
→ `200` `{ "token": "...", "rol": "cocina", "nombre": "Cocina", "usuarioId": 2, "meseroId": null, "expiraEn": "..." }`
· `401 NO_AUTENTICADO` con el mismo mensaje si el usuario no existe, la clave no coincide o la cuenta está inactiva.
· `429 DEMASIADOS_INTENTOS` tras 5 fallos del mismo usuario desde la misma IP, o 20 fallos de cualquier usuario desde una IP, en 15 minutos (`LOGIN_MAX_INTENTOS`, `LOGIN_BLOQUEO_MINUTOS`). Mientras dura el bloqueo responde `429` aunque la clave sea correcta; el encabezado `Retry-After` dice cuántos segundos faltan. Un login correcto borra los fallos de ese usuario.

### `GET /api/auth/yo`
Perfil del token (`rol`, `nombre`, `meseroId` o `comensalId`, `expiraEn`). Sin token → `401`.

### Interruptor `AUTH_REQUERIDA`
- `false` (desarrollo, por defecto): las rutas responden sin token. Si llega un token se valida igual: inválido → `401`; de otro rol → `403 SIN_PERMISO`.
- `true` (piloto y demo): sin token → `401`; rol incorrecto → `403`.
- Pedidos con `true`: `POST /api/pedidos`, `GET /api/pedidos/:id` y `POST /api/pedidos/:id/items` exigen el token del comensal (o de admin); sin token → `401`, mesero o cocina → `403`. Así, saber el número de un pedido no basta para verlo ni para pedir a nombre de otro.
- Siguen abiertos sin token en ambos modos: menú, mesas, `POST /api/comensales` (es donde se obtiene el token) y `GET /api/comensales/:id`.
- Con token de comensal, solo puede actuar sobre sí mismo (`403` si usa otro `comensalId` o el pedido de otro). **El frontend del comensal debe enviar siempre su token.**
- En producción con `AUTH_REQUERIDA=true` es obligatorio `AUTH_SECRETO` (≥ 32 caracteres).

### Cuentas de demostración (solo modo memoria)
`admin / demo-admin`, `cocina / demo-cocina`, `mesero.a`, `mesero.b`, `mesero.c` / `demo-mesero`. No son contraseñas reales.
Para MySQL, el hash de cada clave se genera con `node scripts/hash-clave.js <clave>` (tabla `usuarios_personal`).
