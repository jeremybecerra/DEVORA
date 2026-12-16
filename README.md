# DEVORA

**Comparte la mesa, no la confusión.**

Sistema web para administrar pedidos individuales dentro de mesas compartidas de un restaurante. Proyecto académico de la Universidad Privada Boliviana (UPB), desarrollado por Adriana Montenegro, Alejandra Sejas, Pamela Condori y Jeremy Becerra.

> **Versión técnica de referencia:** rama [`integracion/final-ps-2026`](https://github.com/jeremybecerra/DEVORA/tree/integracion/final-ps-2026), commit [`0005d91`](https://github.com/jeremybecerra/DEVORA/commit/0005d91), comprobado el **16 de diciembre de 2026**. Si se integra otro cambio, hay que identificar el nuevo commit y repetir las verificaciones afectadas. El commit que incorpore solamente este README puede ser posterior sin modificar el comportamiento del sistema.
>
> **Alcance:** MVP académico ejecutable en entorno local o red privada de confianza. No es un servicio de pagos reales ni un despliegue de producción.

## 1. Qué problema resuelve

Cuando varias personas comparten una mesa, resulta difícil separar consumos y seguir el estado de cada pedido. DEVORA permite registrar pedidos por comensal y coordinar su preparación y entrega mediante **cuatro interfaces conectadas a una misma API**:

| Interfaz | Funcionalidad principal |
|---|---|
| **Comensal** | Acceso por mesa, identificación, menú, pedidos, cuenta personal y modalidad de pago simulada. |
| **Administración** | Consulta y filtros de mesas/pedidos, ocupación, sesiones, asignación o reasignación de meseros y operaciones autorizadas. |
| **Cocina** | Cola de detalles por preparar, agrupación visual de platos iguales y cambios de estado por detalle. |
| **Mesero** | Mesas asignadas, platos listos, recogida y entrega, y registro de pago de demostración. |

El servidor es la fuente de verdad. Los detalles pasan por **`pendiente → en_preparacion → listo → recogido → entregado`**: cocina avanza hasta `listo` y mesero gestiona recogida/entrega. El estado general del pedido se deriva de los estados de sus detalles. La asignación del mesero ocurre cuando una sesión se completa por capacidad o por decisión administrativa; un pedido confirmado puede llegar a cocina antes de esa asignación.

**Fuera del alcance o con límites:** cobros bancarios reales, despliegue público de producción y validación de funcionamiento continuo bajo carga real. Los pagos por efectivo/QR son registros o simulaciones, **no transacciones financieras**.

## 2. Arquitectura

```mermaid
flowchart TB
    C[Comensal] -->|HTTP / JSON| API[API REST - Express / Node.js]
    A[Administración] -->|HTTP / JSON| API
    K[Cocina] -->|HTTP / JSON| API
    M[Mesero] -->|HTTP / JSON| API
    API --> RO[Controladores, servicios y dominio]
    RO --> RP[Repositorios con contrato común]
    RP --> MEM[(Memoria: ensayo)]
    RP --> SQL[(MySQL: persistencia)]
```

Las interfaces **no acceden directamente a MySQL**. El backend separa rutas, controladores, servicios, validaciones, autorización y repositorios. La fuente de datos se selecciona mediante `DATA_SOURCE=memory` o `DATA_SOURCE=mysql`. El modo `?demo=1` del frontend es una simulación distinta del flujo conectado a la API y **no prueba integración ni persistencia**.

Referencias: [`backend/src/routes/`](backend/src/routes/), [`backend/src/services/`](backend/src/services/), [`backend/src/repositories/`](backend/src/repositories/), [`backend/src/config/env.js`](backend/src/config/env.js) y [contrato de la API](backend/docs/contrato-parcial2.md). El ADR y el diagrama explicativo forman parte del expediente académico y deben mantenerse coherentes con este código.

## 3. Requisitos y estructura

- **Node.js 22.21.0** y **npm 10.9.4**: versiones utilizadas en la verificación limpia; el backend declara Node.js `>=20.12` en `package.json`.
- Git, PowerShell (para los comandos mostrados) y navegador moderno.
- **MySQL 8** solamente para el modo persistente; la guía del piloto especifica MySQL 8.0.19 o superior.
- No se requiere un contenedor, una nube ni una pasarela de pago para la reproducción local.

```text
DEVORA/
├── backend/                 API REST, dominio, repositorios, tests y migraciones
│   ├── src/
│   ├── tests/
│   ├── docs/
│   ├── scripts/
│   ├── .env.example
│   └── package.json
├── frontend-comensal/       Interfaz de comensal y tests
├── panel-restaurante/       Administración, cocina y tests
│   └── cocina/
├── modulo/vista-mesero/     Interfaz del mesero y tests
├── scripts/                 Lanzador integrado y verificación de permisos
├── .github/workflows/       Integración continua
└── README.md
```

## 4. Instalación limpia y arranque en memoria

Los siguientes pasos se comprobaron desde **una nueva clonación** en Windows sobre `0005d91`, sin reutilizar el directorio de desarrollo.

```powershell
git clone --branch integracion/final-ps-2026 --single-branch https://github.com/jeremybecerra/DEVORA.git
Set-Location DEVORA
git log -1 --oneline

Set-Location backend
npm.cmd ci
Set-Location ..

node scripts/iniciar-piloto.mjs
```

El lanzador inicia **dos procesos**: backend con frontend de comensal/administración/cocina en `3001` y vista de mesero en `4175`. En este modo fuerza autenticación por roles y utiliza datos ficticios en memoria. Mantener la terminal abierta; detener ambos procesos con **`Ctrl + C`**.

| Recurso | URL local |
|---|---|
| Comensal (mesa de ejemplo) | <http://localhost:3001/?mesa=05> |
| Administración | <http://localhost:3001/panel/> |
| Cocina | <http://localhost:3001/panel/cocina/> |
| Mesero | <http://localhost:4175/> |
| Salud de la API | <http://localhost:3001/api/salud> |

Comprobar desde **otra terminal**:

```powershell
Invoke-RestMethod http://localhost:3001/api/salud
```

Se espera `estado: ok`, `baseDatos: ok` y `fuenteDatos: memory`. Los datos y pedidos creados en este ensayo **desaparecen al reiniciar**. No utilizar información personal real ni exponer el servidor a Internet.

**Cuentas ficticias incluidas exclusivamente en el modo memoria:** `admin` / `demo-admin`; `cocina` / `demo-cocina`; `mesero.a` / `demo-mesero`. Las cuentas de MySQL se crean con contraseñas privadas distintas: **estas claves de demo no deben reutilizarse allí ni en producción**.

### Arranque independiente del backend

Si solo se requiere la API, desde `backend/` puede ejecutarse `npm.cmd start`. Su puerto por defecto es **`3000`** y depende de la configuración local. Este modo **no** equivale al lanzador integrado anterior (puertos `3001` y `4175`).

## 5. Piloto con persistencia MySQL

El piloto utiliza **`devora_piloto`**, diferente de la antigua base `devora` y de la base destructible de pruebas `devora_test`. **No ejecutar migraciones de nuevo ni borrar una base que contenga datos sin respaldo.**

La receta paso a paso es [**`backend/docs/guia-devora-piloto.md`**](backend/docs/guia-devora-piloto.md). El orden documentado allí es:

1. Crear el esquema con `backend/docs/parcial2/adriana/00_esquema_base_piloto.sql`.
2. Seleccionar explícitamente `devora_piloto` y aplicar **una sola vez** las migraciones `002_operacion_mesas_meseros_cocina.sql` y `003-ajustes-backend.sql`.
3. Cargar `backend/docs/parcial2/adriana/01_datos_piloto.sql`.
4. Configurar un usuario `devora_app` con permisos limitados; no utilizar `root` para el backend.
5. Crear un `backend/.env` privado tomando `.env.example` como referencia. Usar `DATA_SOURCE=mysql`, `DB_NAME=devora_piloto`, los datos de conexión propios, `AUTH_REQUERIDA=true`, un `AUTH_SECRETO` fijo de al menos 32 caracteres y **orígenes CORS explícitos**, por ejemplo `http://localhost:3001,http://localhost:4175`.
6. Desde `backend/`, ejecutar `npm.cmd run db:cuentas` para crear las cuentas de personal con contraseñas privadas y `npm.cmd run db:verificar` para comprobar tablas, datos y huellas.
7. Desde la raíz del repositorio, iniciar con:

```powershell
node scripts/iniciar-piloto.mjs --mysql
```

El lanzador rechaza `DB_NAME` distinto de `devora_piloto`, `DB_USER=root` y `CORS_ORIGINS=*` en el modo MySQL. El archivo `.env` y las contraseñas **no se suben a Git ni se incluyen en evidencias públicas**. Si hay variables de entorno ya definidas en la terminal, estas pueden tener prioridad sobre `.env`; verificar su valor antes de ejecutar el piloto.

Para observar persistencia, crear un pedido ficticio, detener el backend, reiniciarlo con la **misma base MySQL** y consultar el pedido otra vez. Registrar IDs, consultas, estado anterior/posterior y commit. La conservación de datos del piloto debe acreditarse mediante evidencia ejecutada; **no se deduce del ensayo en memoria**.

**Pruebas MySQL:** `npm.cmd run test:mysql` está diseñado para una base de pruebas separada que puede reinicializarse. Seguir el procedimiento de la guía y **nunca apuntar estas pruebas a `devora_piloto` ni a una base de producción**.

## 6. Recorrido funcional reproducible

Utilizar el lanzador integrado, sin `demo=1` y con nombres ficticios:

1. **Comensal:** abrir la mesa 05, registrar un participante, elegir un producto disponible y confirmar su pedido.
2. **Administración:** comprobar mesa, sesión y pedido. Si la sesión todavía está en formación, completarla mediante una acción administrativa para permitir la asignación de mesero.
3. **Cocina:** localizar el detalle y avanzar `pendiente → en_preparacion → listo`.
4. **Mesero asignado:** localizar el plato, marcarlo `recogido` y después `entregado`.
5. **Comprobación:** verificar el mismo pedido y su estado final, sin duplicados.

**Excepción relevante:** un producto agotado debe producir `HTTP 409` con código `PRODUCTO_NO_DISPONIBLE` y no crear pedido. Una solicitud posterior válida debe poder confirmarse. La repetición del mismo `Idempotency-Key` para la misma operación no debe generar un segundo pedido.

El **16/12/2026**, en el entorno de memoria de la instalación limpia, se observó el flujo completo en las cuatro vistas (comprobación manual realizada por Jeremy) y se ejecutó una comprobación API adicional de producto agotado, sustitución por limonada y reintento sin duplicado. Estos resultados no reemplazan las pruebas específicas de MySQL.

## 7. Pruebas automatizadas y cobertura

Las cuatro suites se ejecutan por separado desde la raíz del repositorio. Son pruebas de Node.js y no requieren un navegador para su ejecución habitual.

```powershell
Push-Location backend
npm.cmd test
Pop-Location

Push-Location frontend-comensal
npm.cmd test
Pop-Location

Push-Location modulo/vista-mesero
npm.cmd test
Pop-Location

Push-Location panel-restaurante
npm.cmd test
Pop-Location
```

**Resultados locales registrados para `0005d91`, 16/12/2026 (modo memoria):**

| Módulo | Aprobadas | Fallidas | Omitidas |
|---|---:|---:|---:|
| Backend | 122 | 0 | 1 |
| Comensal | 351 | 0 | 0 |
| Mesero | 113 | 0 | 0 |
| Administración y cocina | 36 | 0 | 0 |
| **Total** | **622** | **0** | **1** |

La prueba omitida del backend corresponde a una comprobación que requiere MySQL en un entorno preparado; **no debe contabilizarse como aprobada**. Los resultados `test:mysql` se informan **por separado**, sin sumarlos automáticamente a los 622 si se solapan.

### Cobertura

Medida con **Node.js 22.21.0 Test Runner**, `node --test --experimental-test-coverage`, excluyendo carpetas de pruebas (`test/**` y `tests/**`) del informe. Ejemplo desde cada módulo:

```powershell
node --test --experimental-test-coverage `
  "--test-coverage-exclude=test/**" `
  "--test-coverage-exclude=tests/**"
```

| Módulo | Líneas | Ramas | Funciones |
|---|---:|---:|---:|
| Backend | **79,30 %** | 88,71 % | 95,45 % |
| Comensal | **99,53 %** | 90,85 % | 96,92 % |
| Mesero | **100,00 %** | 97,01 % | 100,00 % |
| Administración y cocina | **99,08 %** | 93,19 % | 92,68 % |

Estos porcentajes corresponden a los **archivos incluidos en cada reporte**, no a una cobertura global ponderada calculada de todo el repositorio. La consigna pide al menos 60 % del **código evaluable representativo**: el equipo debe justificar alcance/exclusiones y consolidar numeradores y denominadores **sin promediar porcentajes**. Que las pruebas pasen y exista cobertura alta no garantiza ausencia de defectos.

## 8. Integración continua

El flujo [`.github/workflows/devora-pruebas.yml`](.github/workflows/devora-pruebas.yml) ejecuta en GitHub Actions las cuatro suites con **Node.js 22.21.0** y fuente `memory`, al hacer push, pull request o una ejecución manual. No ejecuta un despliegue automático ni sustituye la validación MySQL real.

En el commit `0005d91` se comprobó la **ejecución #9 de GitHub Actions, exitosa**, con el trabajo `pruebas` en verde. Las evidencias locales y el enlace específico de esa ejecución se conservan en el expediente técnico. [Consultar ejecuciones de CI](https://github.com/jeremybecerra/DEVORA/actions).

## 9. Verificación de permisos y recuperación

### Permisos por rol

Con el lanzador activo en memoria, desde otra terminal:

```powershell
node scripts/verificar-permisos.mjs
```

Se ejecutaron **13/13 verificaciones de acceso aprobadas** sobre `0005d91`: solicitudes sin token rechazadas con `401`, restricciones entre roles con `403` y lecturas autorizadas con `200`. Esto prueba los escenarios ejercitados, **no una auditoría integral de seguridad**. En MySQL, el script admite `--mysql` y necesita credenciales privadas de cuentas piloto, según su configuración.

### Fallo controlado y recuperación

En una copia limpia y modo memoria se comprobó:

1. `GET /api/salud` → `estado=ok`, `fuenteDatos=memory`.
2. Detención controlada con `Ctrl+C` → la API deja de responder.
3. Reinicio con `node scripts/iniciar-piloto.mjs` → la API vuelve a responder con `estado=ok`.

Esta prueba acredita **recuperación del servicio**, **no recuperación de pedidos**: en memoria los datos se pierden. La comprobación de persistencia tras reinicio en MySQL requiere evidencia independiente con la misma versión y base de datos.

## 10. Seguridad, operación y límites

- La API valida peticiones y distingue permisos de `comensal`, `cocina`, `mesero` y `admin` mediante autenticación Bearer cuando `AUTH_REQUERIDA=true`.
- El backend calcula totales, controla transiciones de detalles, maneja errores y usa claves de idempotencia para reducir duplicaciones al reintentar.
- El modo MySQL exige limitar privilegios del usuario de base y configurar secretos locales, sin compartir `.env`.
- **`CORS_ORIGINS` no sustituye la autorización**. El modo memoria integrado permite `*` solo como entorno de ensayo aislado; no utilizarlo como despliegue público.
- Sin `AUTH_SECRETO` fijo, los tokens pierden validez al reiniciar. En producción, configurar un secreto estable.
- No usar nombres, teléfonos, contraseñas ni otros datos personales reales en pruebas o capturas; revisar las evidencias antes de compartirlas.
- Los pagos son simulados. No se ha verificado despliegue público con HTTPS, recuperación de pérdida de la base de datos, ni pruebas de carga en restaurantes reales para esta versión.
- Si cambian el código o la configuración después de `0005d91`, repetir al menos las verificaciones afectadas y actualizar la referencia de versión en la documentación.

## 11. Responsabilidades y documentación de apoyo

| Integrante | Área técnica principal |
|---|---|
| Adriana Montenegro | Modelo y migraciones de MySQL, persistencia y verificación de datos. |
| Pamela Condori | Backend, contratos API, autenticación, reglas y pruebas de integración. |
| Alejandra Sejas | Interfaces de comensal y mesero, pruebas, trazabilidad y aceptación. |
| Jeremy Becerra | Administración y cocina, integración, CI, arquitectura y reproducción técnica. |

Documentos relevantes del repositorio:

- [Guía de preparación de MySQL para el piloto](backend/docs/guia-devora-piloto.md).
- [Contrato API del segundo parcial](backend/docs/contrato-parcial2.md); consultar también el [código de rutas](backend/src/routes/) para confirmar el comportamiento vigente.
- [Backend](backend/README.md) y [API histórica](backend/API.md): algunos pasajes describen incrementos anteriores; prevalece el contrato implementado y la presente guía de ejecución.
- [Arquitectura del comensal](frontend-comensal/ARQUITECTURA.md).
- [README del mesero](modulo/vista-mesero/README.md).
- [Ejecuciones de GitHub Actions](https://github.com/jeremybecerra/DEVORA/actions).

**Criterio de cierre:** una funcionalidad se considera *implementada* cuando existe en el código; *verificada* cuando se dispone de una comprobación ejecutada con resultado y versión; *pendiente* cuando falta esa evidencia o esa funcionalidad. No extrapolar los resultados de memoria a MySQL ni los de un commit a uno posterior sin verificación.
