# DEVORA – Cocina (bloque 3)

## Ejecutar

Con el servidor DEVORA del primer parcial, abrir `/panel/cocina/?demo=1`.
El modo de prueba está identificado en pantalla y no llama a la API ni persiste datos.
La ruta sin `demo=1` intenta usar el contrato HTTP provisional, que aún no está implementado en el backend base. No es una demo integrada ni un entorno autorizado de producción.

## Contrato propuesto para acordar con Pamela y Adriana

- `GET /api/cocina/cola`: arreglo de detalles activos (`pendiente`, `en_preparacion`, `listo`); excluir cancelados, recogidos y entregados. Cada detalle incluye `detalleId` (identificador único estable), `pedidoId`, `mesaId`, `productoId`, `nombre`, `cantidad` (entero positivo), `estado`, `fecha` (instante ISO con zona). Usar tipos consistentes de identificadores. Las fechas representan llegada del pedido.
- `PATCH /api/cocina/detalles/:id/estado`: JSON `{ "estado": "en_preparacion" }` o `{ "estado": "listo" }`. El servidor valida rol, transición, concurrencia e idempotencia y persiste antes de responder con 2xx. La vista consulta la cola después de la escritura.
- Rutas, nombres de campos, autenticación y manejo de versiones pendientes de aprobación. Adaptar `js/config.js`, `js/api.js` y validación en `js/cola.js` cuando se confirme el contrato. No usar las rutas provisionales como especificación aprobada.
- La agrupación es solo visual: cada botón actúa sobre un detalle, no sobre todos los platos iguales. El tiempo es desde la llegada, no desde el último cambio de estado. El modo prueba no verifica persistencia ni permisos.

## Pruebas

Desde `panel-restaurante`, ejecutar `npm.cmd run test:coverage`.
Se incluye la cobertura de `js/*.js` y `cocina/js/*.js`.
