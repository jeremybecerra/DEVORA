# DEVORA · Contrato de la API (v1 — VIGENTE)

**Responsable:** Pamela (backend). **Estado:** implementado en memoria y en MySQL.
**Última verificación:** 16/12/2026 sobre el commit `0005d91`: 122 pruebas aprobadas en memoria y 100/100 contra MySQL 8.0.39 (`npm run test:mysql`).
**Base de datos:** esquema + migración 002 (Adriana) + `docs/migraciones/003-ajustes-backend.sql` (Pamela). Preparación en `docs/guia-devora-piloto.md`.

Base: `/api` · JSON · fechas en UTC ISO 8601 · errores con el mismo formato del primer parcial
(`{ codigo, mensaje, detalles? }`). Nuevos códigos: `401 NO_AUTENTICADO`, `403 SIN_PERMISO`,
`409 TRANSICION_INVALIDA`, `409 SIN_MESERO_DISPONIBLE`, `409 SESION_CERRADA`, `409 PEDIDOS_PENDIENTES`.

---

## 1. Reglas confirmadas (respuesta a la propuesta de Jeremy)

| # | Regla | Decisión |
|---|---|---|
| R1 | El pedido llega a cocina al confirmarse, aunque no haya mesero | **Sí.** `POST /api/pedidos` crea los detalles en `pendiente` y ya aparecen en `GET /api/cocina/cola`. |
| R2 | Unidad de preparación = detalle completo (con su cantidad); agrupar es solo visual | **Sí.** Cada `PATCH` actúa sobre un `detalleId`. |
| R3 | Mesa completa por capacidad **o** confirmación del administrador | **Sí.** Al registrarse el comensal N° `capacidad` la sesión pasa a `completa`; el admin también puede forzarlo. Abrir el QR no dispara nada. |
| R4 | Asignación automática del mesero + reasignación desde el panel con historial | **Sí.** Al completarse: mesero activo con menos mesas activas (empate → menor id). Reasignar cierra la asignación anterior y abre otra en una sola transacción. |
| R5 | `recogido` y `entregado` son del mesero | **Sí.** Cocina solo `pendiente → en_preparacion → listo`. |
| R6 | Pagos únicamente simulados | **Sí.** Solo se guarda la intención (`efectivo` / `qr_simulado`) y un registro `registrado_demo`. Nunca hay cobro real. |
| R7 | Si no hay mesero disponible | La sesión queda `completa` sin mesero y el panel la muestra en alerta; el admin asigna a mano. |
| R8 | Agregar productos a un pedido ya en cocina | Solo mientras **todos** sus detalles estén `pendiente`. Si cocina ya empezó → `409 PEDIDO_CERRADO` (el mismo código del primer parcial, que el frontend del comensal ya muestra: "haz un pedido nuevo"). Así nunca se pisa el estado de una línea. |
| R9 | Estado general del pedido | Se **calcula** desde sus detalles (ver §3). Ya no se cambia a mano, salvo cancelar. |
| R10 | Actualización de pantallas | Polling cada 5 s. El servidor es la fuente de verdad; las listas vienen ordenadas y sin duplicados. |

## 2. Sesión de mesa

Una mesa tiene como máximo **una sesión abierta**. La sesión se crea sola cuando se registra el primer comensal
de una mesa sin sesión abierta. Estados: `formando → completa → en_servicio → cerrada`
(`en_servicio` = ya tiene mesero asignado). Al cerrarla, la mesa queda libre para el siguiente grupo y todo queda en el historial.

## 3. Estados por detalle y del pedido

```
detalle:  pendiente → en_preparacion → listo → recogido → entregado
              │ (cocina)        (cocina)   (mesero)   (mesero)
              └→ cancelado (solo admin, solo desde pendiente)
```
El mesero puede pasar `listo → entregado` directo (se guardan ambas horas).

Estado del pedido (calculado, se mantiene el enum del primer parcial):

| Condición sobre sus detalles (sin contar cancelados) | Pedido |
|---|---|
| todos cancelados | `cancelado` |
| todos `entregado` | `entregado` |
| todos `listo`, `recogido` o `entregado` | `listo` |
| alguno ya salió de `pendiente` | `en_preparacion` |
| todos `pendiente` | `recibido` |

## 4. Autenticación y roles

Roles: `comensal`, `mesero`, `cocina`, `admin`. Token en `Authorization: Bearer <token>` (firmado por el servidor, expira en 12 h).
En el piloto se usan cuentas de demostración (nunca contraseñas reales); se entregan en la ficha técnica.

| Rol | Puede |
|---|---|
| comensal | Su propia cuenta, sus pedidos, declarar su modalidad de pago |
| cocina | Ver la cola y mover detalles hasta `listo`. No ve importes ni pagos |
| mesero | Solo sus mesas asignadas; recoger/entregar; registrar pago simulado. No cambia precios |
| admin | Todo el panel: ocupación, meseros, completar/cerrar sesión, reasignar, cancelar |

Las rutas del primer parcial (`/api/mesas`, `/api/productos`, `POST /api/comensales`, `POST /api/pedidos`…) siguen funcionando igual
para no romper el frontend del comensal. `GET /api/pedidos` y `PATCH /api/pedidos/:id/estado` pasan a requerir rol `admin`.

**Interruptor `AUTH_REQUERIDA`** (variable de entorno). Con `false` (desarrollo) las rutas aceptan llamadas sin token,
para que nadie se bloquee mientras conecta su vista; si llega un token, igual se valida. Con `true` (piloto y demo) se exigen
token y rol. El mesero siempre se identifica por su token (`/me`): nunca se manda su id en la URL.
Con `true`, los pedidos (`POST /api/pedidos`, `GET /api/pedidos/:id`, `POST /api/pedidos/:id/items`) exigen el token
del comensal dueño (o admin). El login se bloquea 15 minutos tras 5 fallos (`429 DEMASIADOS_INTENTOS`).

### `POST /api/auth/login`
```json
{ "usuario": "cocina1", "clave": "••••" }
```
→ `200`
```json
{ "token": "eyJ...", "rol": "cocina", "nombre": "Cocina", "meseroId": null, "expiraEn": "2026-12-14T04:00:00.000Z" }
```
`401 NO_AUTENTICADO` si usuario o clave no coinciden (mismo mensaje en ambos casos).

### `GET /api/auth/yo` → `{ "rol": "mesero", "nombre": "Mesero Piloto A", "meseroId": 1001 }`

---

## 5. Comensal (Alejandra)

### `POST /api/comensales` → `201` (cambia: agrega `sesionId` y `token`)
```json
{ "mesaId": "05", "nombre": "Pame" }
```
```json
{ "id": 12, "mesaId": "05", "nombre": "Pame", "sesionId": 7, "modalidadPago": "sin_definir",
  "creadoEn": "2026-12-13T20:00:00.000Z", "token": "eyJ..." }
```
Si con este comensal se llega a la capacidad, el servidor completa la sesión y asigna mesero en la misma operación.

### `GET /api/comensales/:id/cuenta` (token del mismo comensal, o mesero de esa mesa, o admin)
```json
{
  "comensalId": 12, "nombre": "Pame", "mesaId": "05", "sesionId": 7,
  "modalidadPago": "efectivo", "pagoDemoEstado": "pendiente",
  "pedidos": [
    { "id": 31, "estado": "en_preparacion", "fecha": "2026-12-13T20:03:00.000Z", "total": 47,
      "detalles": [
        { "detalleId": 88, "productoId": 1, "nombre": "Silpancho", "cantidad": 1, "precio": 35, "subtotal": 35, "estado": "en_preparacion" },
        { "detalleId": 89, "productoId": 5, "nombre": "Limonada", "cantidad": 1, "precio": 12, "subtotal": 12, "estado": "listo" }
      ] }
  ],
  "total": 47
}
```

### `PATCH /api/comensales/:id/modalidad-pago` (token del mismo comensal)
```json
{ "modalidadPago": "qr_simulado" }
```
Valores: `sin_definir`, `efectivo`, `qr_simulado`. → `200` con `{ "comensalId": 12, "modalidadPago": "qr_simulado" }`.

Además, cada `detalle` de `POST/GET /api/pedidos/:id` ahora incluye `detalleId` y `estado`.

---

## 6. Cocina (Jeremy) — mismo formato que ya usa `panel-restaurante/cocina`

### `GET /api/cocina/cola` (rol `cocina` o `admin`)
Arreglo de detalles en `pendiente`, `en_preparacion` o `listo` (excluye recogidos, entregados y cancelados), ordenado por `fecha` ascendente.
```json
[
  { "detalleId": 88, "pedidoId": 31, "mesaId": "05", "comensalNombre": "Pame",
    "productoId": 1, "nombre": "Silpancho", "cantidad": 1, "estado": "en_preparacion",
    "fecha": "2026-12-13T20:03:00.000Z", "actualizadoEn": "2026-12-13T20:05:10.000Z" }
]
```
Los únicos campos nuevos respecto a lo que valida `cola.js` son `comensalNombre` y `actualizadoEn` (opcionales para la vista).

### `PATCH /api/cocina/detalles/:id/estado` (rol `cocina` o `admin`)
```json
{ "estado": "en_preparacion" }
```
→ `200` con el detalle actualizado (mismo formato de la cola).
- Transición no permitida → `409 TRANSICION_INVALIDA`.
- **Idempotente:** pedir el estado en el que ya está responde `200` sin cambiar nada (dos cocineros tocando el mismo botón no generan error).

---

## 7. Mesero (Alejandra)

### `GET /api/meseros/me/mesas` (rol `mesero`)
Solo las sesiones con asignación **activa** de este mesero.
```json
[
  {
    "sesionId": 7, "mesaId": "05", "mesaNombre": "Mesa 05", "estado": "en_servicio",
    "capacidad": 4, "personas": 4, "asignadaEn": "2026-12-13T20:02:00.000Z",
    "platosListos": 1,
    "comensales": [
      { "comensalId": 12, "nombre": "Pame", "total": 47, "modalidadPago": "efectivo", "pagoDemoEstado": "pendiente" }
    ],
    "totalMesa": 160
  }
]
```

### `GET /api/meseros/me/platos-listos` (rol `mesero`)
Detalles en `listo` o `recogido` de sus mesas, más antiguos primero.
```json
[
  { "detalleId": 89, "pedidoId": 31, "mesaId": "05", "comensalId": 12, "comensalNombre": "Pame",
    "nombre": "Limonada", "cantidad": 1, "estado": "listo", "listoEn": "2026-12-13T20:06:00.000Z" }
]
```

### `PATCH /api/meseros/detalles/:id/entrega` (rol `mesero`, solo de sus mesas)
```json
{ "estado": "recogido" }
```
`recogido` o `entregado`. Si el detalle no es de una mesa suya → `403 SIN_PERMISO`. Idempotente como en cocina.

### `PATCH /api/meseros/comensales/:id/pago-demo` (rol `mesero`, solo de sus mesas)
```json
{ "estado": "registrado_demo" }
```
Marca que el comensal "pagó" en la simulación. La respuesta incluye `"simulado": true`. No mueve dinero.

---

## 8. Panel / administrador (Jeremy)

### `GET /api/admin/mesas` — ocupación
```json
[
  { "mesaId": "05", "nombre": "Mesa 05", "estadoMesa": "abierta", "capacidad": 4,
    "sesion": { "id": 7, "estado": "en_servicio", "personas": 4, "creadaEn": "2026-12-13T19:58:00.000Z" },
    "mesero": { "id": 1001, "nombre": "Mesero Piloto A" },
    "pedidosActivos": 3 },
  { "mesaId": "06", "nombre": "Mesa 06", "estadoMesa": "abierta", "capacidad": 4,
    "sesion": null, "mesero": null, "pedidosActivos": 0 }
]
```

### `GET /api/admin/meseros` — disponibles y carga
```json
[ { "id": 1001, "nombre": "Mesero Piloto A", "activo": true, "mesasActivas": 1 } ]
```

### `PATCH /api/sesiones/:id/completar` — confirmar mesa completa a mano
Sin cuerpo. Dispara la asignación automática. Si ya estaba completa responde `200` sin reasignar.

### `PATCH /api/sesiones/:id/mesero` — reasignar
```json
{ "meseroId": 1002, "motivo": "Mesero A salió de turno" }
```
→ `200` con la sesión y su asignación nueva. La anterior queda `finalizada` en el historial.

### `GET /api/sesiones/:id/asignaciones` — historial
```json
[
  { "id": 3, "meseroId": 1001, "meseroNombre": "Mesero Piloto A", "origen": "automatica", "motivo": null,
    "estado": "finalizada", "asignadaEn": "...", "finalizadaEn": "..." },
  { "id": 4, "meseroId": 1002, "meseroNombre": "Mesero Piloto B", "origen": "manual", "motivo": "Mesero A salió de turno",
    "estado": "activa", "asignadaEn": "...", "finalizadaEn": null }
]
```

### `PATCH /api/sesiones/:id/cerrar`
Cierra la sesión y su asignación. Si hay detalles sin entregar ni cancelar → `409 PEDIDOS_PENDIENTES`.

### `PATCH /api/pedidos/:id/estado` (cambia)
Solo admite `{ "estado": "cancelado" }` y solo si todos los detalles siguen `pendiente`. El avance normal lo hacen cocina y mesero.

---

## 9. Reintentos y rechazos al pedir

**`Idempotency-Key`** (encabezado opcional, hasta 80 caracteres) en `POST /api/pedidos` y `POST /api/pedidos/:id/items`. La vista genera una clave por operación y la repite si reintenta.

| Operación | Si se repite la misma clave | Dónde se guarda la clave |
|---|---|---|
| Crear pedido | `200` con el pedido ya creado; no se duplica | Repositorio: con MySQL se conserva al reiniciar el servidor |
| Agregar productos | El resultado del primer envío; no vuelve a sumar | Memoria del servidor, 10 minutos: se pierde al reiniciar |

**Limitación conocida:** si el servidor se reinicia entre un agregado y su reintento, el agregado podría repetirse.

| `409` al crear o agregar | Causa |
|---|---|
| `PRODUCTO_NO_DISPONIBLE` | El producto se agotó |
| `MESA_CERRADA`, `SESION_CERRADA` | La mesa no recibe pedidos o la visita terminó |
| `COMENSAL_OTRA_MESA` | El comensal no pertenece a esa mesa |
| `PEDIDO_CERRADO` | Cocina ya empezó: hay que crear un pedido nuevo |
| `CANTIDAD_MAXIMA` | Más de 20 unidades del mismo producto |
| `CONFLICTO_CONCURRENCIA` | El pedido cambió a la vez y los reintentos internos no bastaron |

Ninguno de estos rechazos guarda cambios, así que el comensal puede corregir su selección y enviar otra vez con una clave nueva.

## 10. Historial: cambios pedidos a la migración 002 (ya aplicados)

1. **`asignaciones_mesa`**: agregar `origen ENUM('automatica','manual') NOT NULL DEFAULT 'automatica'` y `motivo VARCHAR(120) NULL` (historial de reasignaciones que pide Jeremy).
2. **Cuentas del personal**: tabla `usuarios_personal (id, usuario UNIQUE, clave_hash, rol ENUM('admin','cocina','mesero'), mesero_id NULL FK, activo)`. Las claves se guardan con hash (scrypt), nunca en texto.
3. **`detalles_pedido`**: agregar `actualizado_en DATETIME(3) ... ON UPDATE CURRENT_TIMESTAMP(3)` para medir tiempos y que la vista sepa qué cambió.
4. **Importante para el backend:** hoy `actualizarDetalles` borra y vuelve a insertar las líneas del pedido; con estados por detalle eso perdería el estado de cocina. Lo cambio yo en el repositorio (UPDATE de las líneas existentes + INSERT de las nuevas) junto con la regla R8.
5. El resto (capacidad, meseros, sesiones_mesa, sesion_id, modalidad_pago, estado_preparacion y horas) **queda aprobado como está**.

## 11. Historial: orden de trabajo del segundo parcial

1. Todos confirman este contrato (o comentan cambios).
2. Adriana ajusta la migración 002 y la prueba en `devora_piloto`, sube a su rama.
3. Pamela implementa en `feature/parcial2-backend`, primero en memoria (para que Ale y Jere puedan conectar ya), luego MySQL; pruebas de permisos, concurrencia e idempotencia.
4. Alejandra y Jeremy cambian sus `config.js`/`api.js` a estas rutas y prueban contra el backend en memoria.
5. Integración en una rama común, prueba end-to-end desde celulares, tag `v2.0.0-mvp` para la demo.
