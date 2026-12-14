# DEVORA - Vista del Mesero

## Descripción

Módulo frontend desarrollado para el personal de servicio
del restaurante DEVORA.

Permite consultar las mesas asignadas, revisar los pedidos
de cada comensal, mantener cuentas individuales y gestionar
la recogida y entrega de productos preparados por cocina.

El módulo consume los servicios del backend mediante una
API REST y utiliza autenticación basada en tokens.

## Funcionalidades

- Inicio y cierre de sesión del mesero.
- Recuperación de sesión al recargar la página.
- Consulta de mesas asignadas.
- Visualización de ocupación de mesas.
- Consulta simultánea de cuentas individuales.
- Visualización de productos, cantidades y subtotales.
- Seguimiento de estados de preparación.
- Consulta de platos listos.
- Confirmación de recogida y entrega.
- Registro individual de pagos simulados.
- Notificaciones de nuevos platos preparados.
- Actualización automática cada cinco segundos.
- Detección de cambios para evitar renderizados innecesarios.
- Diseño adaptable a celulares, tablets y computadoras.

## Arquitectura

El módulo utiliza una arquitectura modular basada en MVC
y separación de responsabilidades.

```text
vista-mesero/
├── index.html
├── package.json
├── dev-server.mjs
├── interfaz/
│   ├── estilos/
│   └── vistas/
├── codigo/
│   ├── inicio.js
│   ├── configuracion/
│   ├── dominio/
│   │   ├── contratos/
│   │   └── modelos/
│   ├── infraestructura/
│   │   ├── almacenamiento/
│   │   ├── comunicacion/
│   │   └── repositorios/
│   └── presentacion/
│       └── controladores/
└── test/
```

### Presentación

Gestiona los eventos del usuario, la navegación, las
operaciones del mesero y la coordinación de las vistas.

### Dominio

Contiene los contratos y modelos encargados de detectar
cambios en el panel y generar alertas de nuevos platos.

### Infraestructura

Centraliza las solicitudes HTTP, el manejo de tokens,
el almacenamiento de sesión y el acceso a la API.

### Interfaz

Contiene las vistas y estilos utilizados para presentar
la información del restaurante.

## Patrones de diseño

### MVC

Separa la presentación visual, los controladores y
los modelos de dominio.

### Repository

Centraliza el acceso a los servicios del backend mediante
el contrato IRepositorioMesero y su implementación HTTP.

### Composición

La vista principal se construye mediante la composición
de vistas especializadas para mesas, cuentas, entregas,
autenticación y alertas.

## Requisitos

- Node.js 22 o compatible con node:test.
- Backend DEVORA en ejecución.
- Navegador web actualizado.

## Ejecución local

Desde la raíz del repositorio:

```powershell
cd modulo/vista-mesero
npm start
```

Abrir:

http://localhost:4175

La API utiliza por defecto:

http://localhost:3000/api

## Integración con el backend

| Método | Endpoint | Finalidad |
|---|---|---|
| POST | /api/auth/login | Autenticación |
| GET | /api/auth/yo | Validación de sesión |
| GET | /api/meseros/me/mesas | Mesas asignadas |
| GET | /api/meseros/me/platos-listos | Platos disponibles |
| GET | /api/comensales/:id/cuenta | Cuenta individual |
| PATCH | /api/meseros/detalles/:id/entrega | Recogida y entrega |
| PATCH | /api/meseros/comensales/:id/pago-demo | Pago simulado |

## Seguridad

El módulo utiliza tokens Bearer para las operaciones
autenticadas.

Las contraseñas no se almacenan en el navegador.

La sesión del mesero se almacena independientemente
de la sesión del comensal.

El frontend aplica validaciones defensivas y el backend
es responsable de autorizar las operaciones y verificar
la pertenencia de las mesas.

## Estados de los productos

```text
Pendiente
    ↓
En preparación
    ↓
Listo
    ↓
Recogido
    ↓
Entregado
```

Los estados se consultan desde el backend. La interfaz
no modifica localmente los estados sin solicitar la
operación correspondiente al servidor.

## Pagos

Los pagos son exclusivamente simulados.

El módulo permite consultar la modalidad seleccionada
por el comensal y registrar individualmente una operación
simulada.

No procesa transacciones bancarias ni cobros reales.

## Pruebas automatizadas

Ejecutar:

```powershell
npm test
```

Las pruebas cubren:

- Detección de alertas.
- Prevención de notificaciones repetidas consecutivas.
- Contratos del repositorio.
- Solicitudes HTTP.
- Autenticación mediante tokens.
- Manejo de errores HTTP.
- Almacenamiento de sesión.
- Detección de cambios del panel.

Las pruebas unitarias HTTP utilizan respuestas controladas
y deben complementarse con pruebas de integración.

## Desarrollo

Rama:

feature/parcial2-comensal-mesero

Responsable:

Alejandra Sejas

Proyecto DEVORA - Segundo parcial.