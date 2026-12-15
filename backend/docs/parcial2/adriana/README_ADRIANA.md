# DEVORA · Adriana · MySQL segundo parcial

**Actualización: 14/12/2026 — coordinada con el contrato y guía de Pamela.**

Estos archivos representan la contribución **SQL de Adriana**, preparada para publicar en su rama. No se declara que esta copia haya sido probada aún contra la computadora de Adriana.

## Archivos aportados

| Ruta desde la raíz del repositorio | Función |
|---|---|
| `backend/docs/parcial2/adriana/00_esquema_base_piloto.sql` | Crea `devora_piloto` e incorpora las mesas y el menú del primer incremento. |
| `backend/docs/migraciones/002_operacion_mesas_meseros_cocina.sql` | Agrega capacidad, meseros, sesiones, asignaciones, estados de cocina y modalidad de pago simulada. |
| `backend/docs/parcial2/adriana/01_datos_piloto.sql` | Inserta únicamente los meseros ficticios 1001, 1002 y 1003; **no abre sesiones**. |
| `backend/docs/parcial2/adriana/02_verificaciones_sql.sql` | Consultas de solo lectura para validar consistencia de datos y operación. |
| `backend/docs/parcial2/adriana/03_indicadores_operativos.sql` | Consultas para métricas reales una vez ejecutado el piloto; no contienen resultados inventados. |

## Separación entre 002 y 003 (IMPORTANTE)

Pamela ya implementó en la rama `feature/parcial2-backend` la migración
`backend/docs/migraciones/003-ajustes-backend.sql`. **No duplicar esos cambios en 002**.

**002 (Adriana)** crea `asignaciones_mesa` sin `origen`/`motivo` y añade a `detalles_pedido` los estados y tiempos de preparación, sin `actualizado_en`.

**003 (Pamela)** añade `asignaciones_mesa.origen` y `motivo`, crea `usuarios_personal` y añade `detalles_pedido.actualizado_en`.

El origen revisado de 002 es la versión del ZIP que Pamela ya utilizó al probar su persistencia MySQL. Esta publicación no sustituye su 003 ni sus scripts de generación de cuentas.

## Orden único de preparación desde cero

1. Partir de una instancia local MySQL 8.0.19+ y revisar/respaldar cualquier base existente. **Nunca borrar una base que tenga registros que se quieran preservar**.
2. En Workbench ejecutar `00_esquema_base_piloto.sql` (crea `devora_piloto` y el catálogo). El script de base debe ejecutarse en un entorno nuevo.
3. Seleccionar `devora_piloto` como esquema activo (doble clic en SCHEMAS y verificar `SELECT DATABASE();`).
4. Ejecutar **una sola vez** `002_operacion_mesas_meseros_cocina.sql` (sin `USE`; trabaja sobre el esquema seleccionado).
5. Ejecutar **una sola vez** la 003 **de Pamela** desde su rama integrada, en ese mismo esquema.
6. Ejecutar `01_datos_piloto.sql`. Debe haber 3 meseros y **0 sesiones iniciales**.
7. Seguir la guía de Pamela: `backend/docs/guia-devora-piloto.md`: usuario limitado, `.env` LOCAL con `DB_NAME=devora_piloto`, `npm run db:cuentas` (claves solo en hashes) y `npm run db:verificar` para comparar huellas.
8. Iniciar con `npm start` y validar las interfaces. Para pruebas automatizadas `npm run test:mysql`, seguir la guía: utilizan **otra** base `devora_test`, no `devora_piloto`.
9. Ejecutar `02_verificaciones_sql.sql` y `03_indicadores_operativos.sql` apuntando a `devora_piloto`. Guardar capturas reales y anotar resultados de prueba.

**Advertencia:** scripts 002 y 003 no son idempotentes, MySQL realiza confirmaciones implícitas del DDL; no ejecutarlos por segunda vez.

## Dependencias/responsabilidades

- **Pamela:** `003-ajustes-backend.sql`, cuentas de personal con hash, guía de base, repositorios MySQL/API y pruebas `npm run db:verificar` / `npm run test:mysql`.
- **Adriana:** 00, 002, datos iniciales y consultas; ejecutar/verificar `devora_piloto` y publicar en su rama.
- **Jeremy:** integrar ramas y probar las cuatro interfaces con `DATA_SOURCE=mysql`.
- **Alejandra:** comprobar flujos de comensal y mesero con la API final.

Documento de referencia de Pamela:
https://github.com/jeremybecerra/DEVORA/blob/feature/parcial2-backend/backend/docs/guia-devora-piloto.md
