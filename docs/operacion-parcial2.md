# DEVORA — Ensayo y operación del segundo parcial

## Alcance actual

Este procedimiento prepara un ensayo local, no un despliegue de producción ni el piloto integrado. Cocina sin `demo=1` necesita el contrato definitivo. La API del primer parcial carece de autenticación y permisos por rol; no usar datos personales, abrir puertos en el router ni publicar un túnel. El modo memoria pierde pedidos al reiniciar. La simulación de cocina tampoco comparte datos con comensal, mesero o panel.

## Arranque reproducible en Windows

Desde la raíz del repositorio, comprobar `git status`, `git rev-parse HEAD`, `node -v` y `npm.cmd -v`. Usar Node.js 22.21.0 para reproducir el entorno de desarrollo.

```powershell
cd backend
npm.cmd ci
cd ..
.\scripts\iniciar-demo.cmd
```

Si ya hay un servidor en el puerto 3001, detenerlo con Ctrl+C en su terminal antes de iniciar el script. No detener servicios desconocidos. El script usa variables temporales y no cambia `.env`. No es necesario cambiar la política de ejecución de PowerShell.

En otra terminal:

```powershell
Invoke-RestMethod http://localhost:3001/api/salud
ipconfig
```

Confirmar `estado=ok` y `fuenteDatos=memory`. Identificar la dirección IPv4 de la interfaz Wi-Fi o Ethernet activa conectada a la misma red privada que el celular. No usar una dirección de VPN, adaptador virtual ni `127.0.0.1` en el celular. Sustituir `IP_DEL_PC` por esa dirección.

| Vista | URL |
|---|---|
| Comensal | `http://IP_DEL_PC:3001/?mesa=05` |
| Panel | `http://IP_DEL_PC:3001/panel/` |
| Cocina simulada | `http://IP_DEL_PC:3001/panel/cocina/?demo=1` |
| Cocina real (pendiente) | `http://IP_DEL_PC:3001/panel/cocina/` |
| Salud | `http://IP_DEL_PC:3001/api/salud` |

Usar exclusivamente una red privada de confianza. No desactivar el firewall. Si Windows solicita autorización de Node.js, permitir acceso solo en redes privadas de confianza si corresponde. Si la red aísla clientes, usar otra red autorizada. No exponer MySQL a la red. Cerrar el servidor con Ctrl+C al terminar.

## Ensayo de acceso multidispositivo (pendiente de ejecución)

1. Abrir salud desde el celular y verificar la respuesta.
2. En el celular, entrar a mesa 05, registrar un nombre ficticio y confirmar un pedido sin `demo=1`.
3. En el PC, observar el mismo pedido en el panel en el siguiente ciclo de actualización. Comparar ID, mesa, productos y total.
4. Abrir cocina simulada en otro navegador y probar sus controles. Registrar esta prueba por separado; no demuestra que el pedido del celular aparezca en cocina.
5. Guardar capturas, logs, versión Git y resultados observados. Si falla un caso, anotar el error en lugar de marcarlo aprobado.

## Integración continua

`.github/workflows/devora-pruebas.yml` ejecuta las suites del backend en memoria, comensal y panel/cocina en cada push, pull request o ejecución manual. No usa secretos de MySQL. La prueba de contrato MySQL puede omitirse intencionalmente con DATA_SOURCE=memory; no se debe contabilizar como aprobada. Consultar la pestaña Actions y guardar el enlace y resultado de la ejecución correspondiente al commit. CI no equivale a despliegue automático (CD).

## Pendientes antes del piloto real

Confirmar contrato y permisos con Pamela; aplicar migraciones y datos exclusivos de prueba con Adriana; integrar mesero de Alejandra; configurar MySQL con `.env` privado y usuario limitado, preparar respaldo y restauración. Probar pedido -> cocina -> mesero -> panel desde dispositivos diferentes, persistencia tras reinicio, errores y accesos por rol. Identificar commit final, credenciales de demostración no productivas y enlace al feedback. No afirmar que los casos están aprobados antes de ejecutarlos.
