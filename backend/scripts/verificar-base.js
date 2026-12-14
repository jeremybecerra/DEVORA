// Revisa que la base del .env (DB_NAME) esté lista para el backend y muestra sus "huellas".
// Solo LEE: no cambia nada.
//
// Uso:  npm run db:verificar
//
// Las huellas son códigos cortos calculados a partir de la estructura (tablas, columnas, tipos)
// y de los datos iniciales (mesas, menú, meseros, cuentas). Si dos computadoras muestran las mismas
// huellas, sus bases son iguales; si alguna cambia, la diferencia está en esa parte.
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import { loadEnvFile, readConfig } from '../src/config/env.js';
import { crearRepositoriosMysql } from '../src/repositories/mysql/index.js';

loadEnvFile();
const { db } = readConfig({ ...process.env, DATA_SOURCE: 'mysql' });
let problemas = 0;
const ok = (texto) => console.log(`  ✔ ${texto}`);
const mal = (texto) => { problemas += 1; console.log(`  ✖ ${texto}`); };
const aviso = (texto) => console.log(`  ⚠ ${texto}`);
const huella = (filas) => crypto.createHash('sha256').update(JSON.stringify(filas)).digest('hex').slice(0, 12);

console.log(`Base "${db.database}" en ${db.host}:${db.port} (usuario ${db.user})`);

// 1. Conexión y migraciones: lo mismo que comprueba el backend al arrancar.
try {
  const repos = await crearRepositoriosMysql(db);
  await repos.cerrar?.();
  ok('Conexión y migraciones 002 y 003 aplicadas');
} catch (error) {
  mal(error.message);
  process.exit(1);
}

const conexion = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password, database: db.database });
try {
  const [[{ version }]] = await conexion.query('SELECT VERSION() AS version');
  const [mayor, menor, parche] = version.split(/[.-]/).map(Number);
  if (mayor > 8 || (mayor === 8 && (menor > 0 || parche >= 19))) ok(`MySQL ${version}`);
  else mal(`MySQL ${version}: se necesita 8.0.19 o superior`);

  // 2. Datos iniciales.
  const [mesas] = await conexion.query('SELECT id, nombre, estado, capacidad FROM mesas ORDER BY id');
  const abiertas = mesas.filter((m) => m.estado === 'abierta');
  if (abiertas.length) ok(`${mesas.length} mesas (${abiertas.length} abiertas, capacidades: ${[...new Set(mesas.map((m) => m.capacidad))].join(', ')})`);
  else mal('No hay mesas abiertas: carga los datos iniciales');

  const [productos] = await conexion.query('SELECT id, nombre, categoria, precio, disponible FROM productos ORDER BY id');
  const disponibles = productos.filter((p) => p.disponible).length;
  if (disponibles) ok(`${productos.length} productos en el menú (${disponibles} disponibles)`);
  else mal('No hay productos disponibles en el menú');

  const [meseros] = await conexion.query('SELECT id, nombre, activo FROM meseros ORDER BY id');
  const activos = meseros.filter((m) => m.activo).length;
  if (activos) ok(`${meseros.length} meseros (${activos} activos)`);
  else mal('No hay meseros activos: sin ellos ninguna mesa recibe mesero');

  // 3. Cuentas del personal (sin leer ni mostrar las claves).
  const [cuentas] = await conexion.query('SELECT usuario, rol, mesero_id, activo, clave_hash LIKE "scrypt$%" AS con_hash FROM usuarios_personal ORDER BY usuario');
  const activas = cuentas.filter((c) => c.activo);
  for (const rol of ['admin', 'cocina', 'mesero']) {
    const deRol = activas.filter((c) => c.rol === rol).map((c) => c.usuario);
    if (deRol.length) ok(`Cuentas ${rol}: ${deRol.join(', ')}`);
    else mal(`No hay cuenta activa de ${rol}: npm run db:cuentas`);
  }
  if (cuentas.some((c) => !c.con_hash)) mal('Hay cuentas con la clave sin cifrar: vuelve a crearlas con npm run db:cuentas');
  const sinCuenta = meseros.filter((m) => m.activo && !cuentas.some((c) => c.mesero_id === m.id));
  if (sinCuenta.length) aviso(`Meseros activos sin cuenta (reciben mesas pero no pueden entrar): ${sinCuenta.map((m) => m.id).join(', ')}`);

  // 4. Estado actual (informativo).
  const [[uso]] = await conexion.query(`SELECT
      (SELECT COUNT(*) FROM sesiones_mesa WHERE estado <> 'cerrada') AS sesiones_abiertas,
      (SELECT COUNT(*) FROM comensales) AS comensales,
      (SELECT COUNT(*) FROM pedidos) AS pedidos`);
  console.log(`  · Sesiones abiertas: ${uso.sesiones_abiertas} · comensales: ${uso.comensales} · pedidos: ${uso.pedidos}`);

  // 5. Huellas para comparar con las bases de los demás.
  const [columnas] = await conexion.query(
    `SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, GENERATION_EXPRESSION
     FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, COLUMN_NAME`,
  );
  const [indices] = await conexion.query(
    `SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, COLUMN_NAME, SEQ_IN_INDEX
     FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`,
  );
  const tablas = [...new Set(columnas.map((c) => c.TABLE_NAME))];
  console.log('\nHuellas (compáralas con las de tus compañeros):');
  console.log(`  estructura: ${huella([columnas, indices])}  (${tablas.length} tablas)`);
  console.log(`  mesas:      ${huella(mesas)}`);
  console.log(`  menú:       ${huella(productos)}`);
  console.log(`  meseros:    ${huella(meseros)}`);
  console.log(`  cuentas:    ${huella(cuentas.map(({ usuario, rol, mesero_id, activo }) => [usuario, rol, mesero_id, activo]))}  (sin claves)`);
} finally {
  await conexion.end();
}

console.log(problemas ? `\n✖ ${problemas} problema(s): revisa los puntos marcados.` : '\n✔ La base está lista para el backend.');
process.exit(problemas ? 1 : 0);
