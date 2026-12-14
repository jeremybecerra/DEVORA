# Guía: crear `devora_piloto` desde cero

Receta única para que **todas las computadoras del equipo tengan la misma base**. Siguiendo los pasos en este orden, al final `npm run db:verificar` muestra unas "huellas" que deben coincidir entre todos.

> **No toca** la base `devora` del primer parcial ni las bases de otras materias.
> **Nunca** se suben claves a GitHub: ni el `.env` ni las claves del personal.

## Qué hace cada archivo y de quién es

| Paso | Archivo | Qué hace | Responsable |
|---|---|---|---|
| 1 | `docs/parcial2/adriana/00_esquema_base_piloto.sql` | Crea `devora_piloto` con las 5 tablas del primer parcial, las mesas y el menú | Adriana |
| 2 | `docs/migraciones/002_operacion_mesas_meseros_cocina.sql` | Capacidad, meseros, sesiones de mesa, asignaciones, estado de cada plato, modalidad de pago | Adriana |
| 3 | `docs/migraciones/003-ajustes-backend.sql` | Historial de reasignación, cuentas del personal, hora de cada cambio de plato | Pamela |
| 4 | `docs/parcial2/adriana/01_datos_piloto.sql` | Meseros del piloto (1001, 1002, 1003) | Adriana |
| 5 | SQL de esta guía | Usuario `devora_app` con permisos mínimos | Cada uno, en su MySQL |
| 6 | `.env` | Conexión del backend a `devora_piloto` | Cada uno, en su computadora |
| 7 | `npm run db:cuentas` | Cuentas del personal con la clave cifrada | Quien prepara la demo |
| 8 | `npm run db:verificar` | Revisa que todo esté listo y muestra las huellas | Todos |

## Requisitos

- MySQL **8.0.19 o superior** (probado con 8.0.39; MySQL 8.4 también sirve) y MySQL Workbench.
- Node.js 20 o superior y, en la carpeta `backend`, `npm install` hecho una vez.

## Antes de empezar: ¿ya tienes una `devora_piloto`?

Si ya existe y tiene datos que quieras conservar, haz primero un respaldo (PowerShell, pide la clave de root):

```powershell
mysqldump --default-character-set=utf8mb4 --single-transaction -u root -p devora_piloto --result-file="C:\respaldos\devora_piloto.sql"
```

Para empezar de cero, en Workbench: `DROP DATABASE devora_piloto;` (**solo** con respaldo hecho o si no tiene nada importante).

## Pasos en MySQL Workbench (conectado como root)

Cada archivo se abre con **File → Open SQL Script** y se ejecuta entero con el **rayo ⚡**. Los avisos amarillos ⚠ sobre "display width" son normales; si sale una ❌ roja, detente y revisa ese paso.

1. **Esquema base:** ejecuta `00_esquema_base_piloto.sql`. Crea la base y en el panel **SCHEMAS** (después de refrescar 🔄) aparece `devora_piloto`.
2. **Elige la base:** en **SCHEMAS**, doble clic en `devora_piloto` (queda en **negrita**). Las migraciones 002 y 003 no dicen a qué base van, a propósito, para no modificar otra por error.
3. **Migración 002:** ejecuta `002_operacion_mesas_meseros_cocina.sql`. **Una sola vez** (si la repites da error porque las columnas ya existen).
4. **Migración 003:** ejecuta `003-ajustes-backend.sql`. También una sola vez.
5. **Datos iniciales:** ejecuta `01_datos_piloto.sql`.
6. **Usuario del backend:** en una pestaña nueva pega esto, cambia `CAMBIA_ESTA_CLAVE` (las dos veces) por una clave tuya y ejecútalo:

   ```sql
   CREATE USER IF NOT EXISTS 'devora_app'@'localhost' IDENTIFIED BY 'CAMBIA_ESTA_CLAVE';
   ALTER USER 'devora_app'@'localhost' IDENTIFIED BY 'CAMBIA_ESTA_CLAVE';
   GRANT SELECT, INSERT, UPDATE, DELETE ON devora_piloto.* TO 'devora_app'@'localhost';
   ```

   El backend solo puede leer y escribir filas de `devora_piloto`: no puede borrar tablas ni tocar otras bases (mínimo privilegio). Si ya tenías `devora_app` de `devora_test`, conserva sus permisos de pruebas y solo suma estos.

## Pasos en la computadora

7. **`.env`** (carpeta `backend`, abrir con el Bloc de notas). Deja así estas líneas:

   ```
   DATA_SOURCE=mysql
   DB_NAME=devora_piloto
   DB_USER=devora_app
   DB_PASSWORD=la clave del paso 6
   AUTH_REQUERIDA=true
   AUTH_SECRETO=un secreto propio
   CORS_ORIGINS=las direcciones del frontend, separadas por coma (no * en el piloto)
   ```

   El secreto se genera con:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

8. **Cuentas del personal:** en la carpeta `backend`:

   ```powershell
   npm run db:cuentas
   ```

   Crea `admin`, `cocina`, `mesero.a`, `mesero.b` y `mesero.c`. Pide cada clave dos veces y **no se ve al escribirla**. Reglas: al menos 8 caracteres, que no contenga el usuario y que no empiece con `demo-` (las claves de demo están en el código y son públicas). En la base solo queda el hash. Si lo ejecutas otra vez, **cambia** la clave de esas cuentas.

   Las claves se pasan **por privado** a quien opere cada rol en la demo; nunca en el grupo, en capturas ni en el informe.

9. **Verificación:**

   ```powershell
   npm run db:verificar
   ```

   Debe terminar con **"✔ La base está lista para el backend."** Al final muestra las huellas:

   ```
   estructura: ...   mesas: ...   menú: ...   meseros: ...   cuentas: ...
   ```

   Compáralas en el grupo: **si son iguales, las bases son idénticas**. Si una no coincide, la diferencia está en esa parte (por ejemplo, "menú" distinto = alguien cambió un precio). La de "cuentas" no incluye las claves.

10. **Arrancar:** `npm start` y probar el login de cocina desde su vista. Para comprobar que los datos se guardan (CA-06): hacer un pedido, cerrar el servidor con Ctrl + C, volver a `npm start` y ver que el pedido sigue ahí.

## Problemas frecuentes

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| `Access denied for user 'devora_app'@'localhost'` | La clave del `.env` no es la del paso 6, o el `.env` no se guardó | Revisa `DB_PASSWORD` y guarda con Ctrl + S |
| `no tiene las migraciones 002 y 003` | Falta un paso o se aplicó en otra base | Repite los pasos 2 a 4 con `devora_piloto` en negrita |
| `Duplicate column name` al ejecutar 002 o 003 | Esa migración ya se había aplicado | No hace falta repetirla; sigue con el siguiente paso |
| `No existen los meseros 1001...` en `db:cuentas` | Falta el paso 5 | Ejecuta `01_datos_piloto.sql` |
| `ECONNREFUSED` | El servicio de MySQL está detenido | Inícialo en Servicios de Windows (MySQL80 / MySQL84) |
| Huellas distintas entre compañeros | Alguien usó otra versión de un archivo o cambió datos a mano | Comparen qué huella difiere y rehagan la base con esta guía |

## Base de pruebas (aparte)

Las pruebas automáticas (`npm run test:mysql`) usan **otra** base, `devora_test`, que se vacía en cada prueba. Se crea con `npm run db:crear-prueba`. Nunca apuntes las pruebas a `devora_piloto`.
