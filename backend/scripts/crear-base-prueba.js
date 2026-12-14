// Crea (o recrea) la base de PRUEBAS devora_test: esquema base + migraciones 002 y 003.
// Solo para pruebas automáticas: se borra y se vuelve a crear entera. Nunca toca devora ni devora_piloto.
//
// Uso:  node scripts/crear-base-prueba.js [ruta-migracion-002.sql]
//   - Si no se indica, usa docs/migraciones/002*.sql del repositorio.
//   - Se conecta como DB_ADMIN_USER (por defecto root) y pide la clave en pantalla (no se muestra).
//   - Da permisos sobre devora_test al usuario DB_USER del .env, que es el que usan las pruebas.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { loadEnvFile } from '../src/config/env.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.DEVORA_TEST_DB_NAME || 'devora_test';
if (!BASE.endsWith('_test')) throw new Error('El nombre de la base de pruebas debe terminar en "_test".');

loadEnvFile();
const migraciones = path.join(RAIZ, 'docs', 'migraciones');
const buscar = (prefijo) => fs.readdirSync(migraciones).find((f) => f.startsWith(prefijo));
const ruta002 = process.argv[2] ? path.resolve(process.argv[2]) : (buscar('002') && path.join(migraciones, buscar('002')));
if (!ruta002 || !fs.existsSync(ruta002)) {
  console.error('No encuentro la migración 002. Pasa su ruta: node scripts/crear-base-prueba.js <ruta-002.sql>');
  process.exit(1);
}
const archivos = [path.join(RAIZ, 'docs', 'esquema-mysql.sql'), ruta002, path.join(migraciones, buscar('003'))];

function pedirClave(texto) {
  if (process.env.DB_ADMIN_PASSWORD !== undefined) return Promise.resolve(process.env.DB_ADMIN_PASSWORD);
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(texto)) rl.output.write(s); };
    rl.question(texto, (clave) => { rl.close(); process.stdout.write('\n'); resolve(clave); });
  });
}

const usuarioAdmin = process.env.DB_ADMIN_USER || 'root';
const clave = await pedirClave(`Clave de MySQL para ${usuarioAdmin}: `);
const conexion = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306),
  user: usuarioAdmin, password: clave, multipleStatements: true,
});
try {
  await conexion.query(`DROP DATABASE IF EXISTS \`${BASE}\``);
  await conexion.query(`CREATE DATABASE \`${BASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conexion.query(`USE \`${BASE}\``);
  for (const archivo of archivos) {
    // Se quitan CREATE DATABASE / USE de los scripts para que todo vaya a la base de pruebas.
    const sql = fs.readFileSync(archivo, 'utf8')
      .split(/\r?\n/)
      .filter((linea) => !/^\s*(CREATE\s+DATABASE|USE)\b/i.test(linea))
      .join('\n');
    await conexion.query(sql);
    console.log(`✔ ${path.basename(archivo)}`);
  }
  const usuarioApp = process.env.DB_USER;
  if (usuarioApp && usuarioApp !== usuarioAdmin) {
    const [hosts] = await conexion.query('SELECT host FROM mysql.user WHERE user = ?', [usuarioApp]);
    for (const { host } of hosts) {
      await conexion.query(`GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, ALTER, INDEX, REFERENCES ON \`${BASE}\`.* TO ?@?`, [usuarioApp, host]);
    }
    console.log(hosts.length ? `✔ Permisos sobre ${BASE} para ${usuarioApp}` : `⚠ El usuario ${usuarioApp} no existe; las pruebas usarán ese usuario del .env.`);
  }
  console.log(`Base ${BASE} lista. Ahora: npm run test:mysql`);
} finally {
  await conexion.end();
}
