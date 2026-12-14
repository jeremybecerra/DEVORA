// Crea o actualiza las cuentas del personal (admin, cocina, meseros) en la tabla usuarios_personal.
// La clave se pide en pantalla (no se muestra) y se guarda SOLO como hash (scrypt). Nunca se escribe en el repo.
//
// Uso:  npm run db:cuentas                       (usa la lista de abajo y la base del .env: DB_NAME)
//       npm run db:cuentas -- --archivo mis-cuentas.local.json
//
// El archivo opcional es una lista JSON con { usuario, rol, nombre, meseroId, clave? }. Si trae "clave"
// no se pregunta (útil para recrear la base rápido). Los archivos *.local.json están en .gitignore:
// no subas claves a GitHub.
//
// Requisitos: migraciones 002 y 003 aplicadas y los meseros ya cargados (datos iniciales del piloto).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import mysql from 'mysql2/promise';
import { loadEnvFile, readConfig } from '../src/config/env.js';
import { hashClave } from '../src/domain/seguridad.js';

const CUENTAS_POR_DEFECTO = [
  { usuario: 'admin', rol: 'admin', nombre: 'Administración', meseroId: null },
  { usuario: 'cocina', rol: 'cocina', nombre: 'Cocina', meseroId: null },
  { usuario: 'mesero.a', rol: 'mesero', nombre: 'Mesero Piloto A', meseroId: 1001 },
  { usuario: 'mesero.b', rol: 'mesero', nombre: 'Mesero Piloto B', meseroId: 1002 },
  { usuario: 'mesero.c', rol: 'mesero', nombre: 'Mesero Piloto C', meseroId: 1003 },
];
const ROLES = ['admin', 'cocina', 'mesero'];
const CLAVE_MINIMA = 8;

function salir(mensaje) {
  console.error(`✖ ${mensaje}`);
  process.exit(1);
}

function leerCuentas() {
  const i = process.argv.indexOf('--archivo');
  if (i === -1) return CUENTAS_POR_DEFECTO;
  const ruta = process.argv[i + 1] && path.resolve(process.argv[i + 1]);
  if (!ruta || !fs.existsSync(ruta)) salir('No encuentro el archivo indicado en --archivo.');
  const cuentas = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  if (!Array.isArray(cuentas) || cuentas.length === 0) salir('El archivo debe ser una lista JSON de cuentas.');
  return cuentas;
}

function validar(cuenta) {
  if (!/^[a-z0-9._-]{3,60}$/.test(cuenta.usuario ?? '')) return 'usuario inválido (3-60 letras minúsculas, números, . _ -)';
  if (!ROLES.includes(cuenta.rol)) return `rol inválido (usa ${ROLES.join(', ')})`;
  if (!cuenta.nombre?.trim()) return 'falta el nombre';
  if (cuenta.rol === 'mesero' && !Number.isInteger(cuenta.meseroId)) return 'un mesero necesita meseroId';
  if (cuenta.rol !== 'mesero' && cuenta.meseroId != null) return 'solo los meseros llevan meseroId';
  return null;
}

function problemaDeClave(clave, usuario) {
  if (clave.length < CLAVE_MINIMA) return `debe tener al menos ${CLAVE_MINIMA} caracteres`;
  if (/^demo-/i.test(clave)) return 'las claves "demo-..." son públicas (están en el código); elige otra';
  if (clave.toLowerCase().includes(usuario.toLowerCase())) return 'no debe contener el nombre de usuario';
  return null;
}

/** Pregunta sin mostrar lo que se escribe (una sola interfaz para no perder lo ya tecleado). */
let rl;
const lineas = [];
const esperando = [];
function preguntarOculto(texto) {
  if (!rl) {
    rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
    rl._writeToOutput = () => {}; // no repetir en pantalla lo que se escribe
    rl.on('line', (linea) => (esperando.length ? esperando.shift()(linea) : lineas.push(linea)));
    rl.on('close', () => { while (esperando.length) esperando.shift()(null); });
  }
  process.stdout.write(texto);
  return new Promise((resolve) => {
    const responder = (linea) => {
      process.stdout.write('\n');
      if (linea === null) salir('Se cerró la entrada antes de terminar.');
      resolve(linea);
    };
    if (lineas.length) responder(lineas.shift()); else esperando.push(responder);
  });
}

async function pedirClave(usuario) {
  for (;;) {
    const clave = await preguntarOculto(`Clave para ${usuario}: `);
    const problema = problemaDeClave(clave, usuario);
    if (problema) { console.log(`  ✖ ${problema}`); continue; }
    if (await preguntarOculto(`Repite la clave para ${usuario}: `) !== clave) { console.log('  ✖ No coinciden, otra vez.'); continue; }
    return clave;
  }
}

loadEnvFile();
const { db } = readConfig({ ...process.env, DATA_SOURCE: 'mysql' });
const cuentas = leerCuentas();
for (const cuenta of cuentas) {
  const error = validar(cuenta);
  if (error) salir(`Cuenta "${cuenta.usuario ?? '?'}": ${error}.`);
  if (cuenta.clave !== undefined) {
    const problema = problemaDeClave(cuenta.clave, cuenta.usuario);
    if (problema) salir(`Clave de "${cuenta.usuario}": ${problema}.`);
  }
}

const conexion = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password, database: db.database })
  .catch((error) => salir(`No pude conectar a MySQL (${db.user}@${db.host}/${db.database}): ${error.message}`));
try {
  const [tabla] = await conexion.query("SHOW TABLES LIKE 'usuarios_personal'");
  if (!tabla.length) salir(`La base "${db.database}" no tiene la tabla usuarios_personal: falta aplicar la migración 003.`);

  const idsMeseros = cuentas.filter((c) => c.rol === 'mesero').map((c) => c.meseroId);
  if (idsMeseros.length) {
    const [filas] = await conexion.query('SELECT id FROM meseros WHERE id IN (?)', [idsMeseros]);
    const faltan = idsMeseros.filter((id) => !filas.some((f) => f.id === id));
    if (faltan.length) salir(`No existen los meseros ${faltan.join(', ')} en "${db.database}". Carga primero los datos iniciales del piloto.`);
  }

  console.log(`Cuentas del personal en la base "${db.database}" (las claves no se muestran):`);
  for (const cuenta of cuentas) {
    const clave = cuenta.clave ?? await pedirClave(cuenta.usuario);
    await conexion.execute(
      `INSERT INTO usuarios_personal (usuario, clave_hash, rol, nombre, mesero_id, activo)
       VALUES (?, ?, ?, ?, ?, 1) AS nueva
       ON DUPLICATE KEY UPDATE clave_hash = nueva.clave_hash, rol = nueva.rol, nombre = nueva.nombre,
                               mesero_id = nueva.mesero_id, activo = 1`,
      [cuenta.usuario, hashClave(clave), cuenta.rol, cuenta.nombre.trim(), cuenta.meseroId ?? null],
    );
    console.log(`  ✔ ${cuenta.usuario} (${cuenta.rol}${cuenta.meseroId ? `, mesero ${cuenta.meseroId}` : ''})`);
  }
  console.log('Listo. Comprueba la base con: npm run db:verificar');
} catch (error) {
  salir(error.code === 'ER_DUP_ENTRY' ? `Ese mesero ya tiene otra cuenta: ${error.message}` : error.message);
} finally {
  rl?.close();
  await conexion.end();
}
