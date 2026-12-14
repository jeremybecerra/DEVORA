import { loadEnvFile, readConfig } from '../src/config/env.js';
import { hashClave } from '../src/domain/seguridad.js';
import { DATOS_INICIALES } from '../src/repositories/memory/datos-iniciales.js';
import { crearRepositoriosMysql } from '../src/repositories/mysql/index.js';

/**
 * Pruebas contra MySQL real: con DEVORA_TEST_DB=mysql, cada prueba de la API usa la base
 * DEVORA_TEST_DB_NAME (por defecto devora_test), vaciada y cargada con los mismos datos del
 * modo memoria antes de cada prueba. Por seguridad solo acepta bases que terminan en "_test":
 * nunca vacía devora ni devora_piloto.
 */
export const USAR_MYSQL = process.env.DEVORA_TEST_DB === 'mysql';

const TABLAS = ['usuarios_personal', 'asignaciones_mesa', 'detalles_pedido', 'pedidos', 'comensales', 'sesiones_mesa', 'meseros', 'productos', 'mesas'];
const hashes = new Map();
const hashDe = (cuenta) => {
  if (!hashes.has(cuenta.id)) hashes.set(cuenta.id, hashClave(cuenta.clave));
  return hashes.get(cuenta.id);
};

export function configPruebaMysql() {
  loadEnvFile();
  const config = readConfig({ ...process.env, NODE_ENV: 'test', DATA_SOURCE: 'mysql', DB_NAME: process.env.DEVORA_TEST_DB_NAME || 'devora_test' });
  if (!config.db.database.endsWith('_test')) {
    throw new Error(`Por seguridad, las pruebas solo vacían bases cuyo nombre termina en "_test" (recibido: ${config.db.database}).`);
  }
  return config;
}

/** Repositorios MySQL sobre una base de prueba recién vaciada y cargada con DATOS_INICIALES. */
export async function repositoriosMysqlLimpios(datos = DATOS_INICIALES) {
  const config = configPruebaMysql();
  const mysql = (await import('mysql2/promise')).default;
  const conexion = await mysql.createConnection({ ...config.db, timezone: 'Z' });
  try {
    await conexion.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const tabla of TABLAS) await conexion.query(`TRUNCATE TABLE ${tabla}`);
    await conexion.query('SET FOREIGN_KEY_CHECKS = 1');
    await conexion.query('INSERT INTO mesas (id, nombre, estado, capacidad) VALUES ?', [datos.mesas.map((m) => [m.id, m.nombre, m.estado, m.capacidad ?? 4])]);
    await conexion.query(
      'INSERT INTO productos (id, nombre, descripcion, categoria, precio, disponible, imagen_url, tiempo_estimado) VALUES ?',
      [datos.productos.map((p) => [p.id, p.nombre, p.descripcion, p.categoria, p.precio, p.disponible ? 1 : 0, p.imagenUrl, p.tiempoEstimado])],
    );
    if (datos.meseros?.length) {
      await conexion.query('INSERT INTO meseros (id, nombre, activo) VALUES ?', [datos.meseros.map((m) => [m.id, m.nombre, m.activo ? 1 : 0])]);
    }
    const cuentas = (datos.usuarios ?? []).filter((u) => !u.meseroId || datos.meseros?.some((m) => m.id === u.meseroId));
    if (cuentas.length) {
      await conexion.query(
        'INSERT INTO usuarios_personal (id, usuario, clave_hash, rol, nombre, mesero_id, activo) VALUES ?',
        [cuentas.map((u) => [u.id, u.usuario, hashDe(u), u.rol, u.nombre, u.meseroId ?? null, 1])],
      );
    }
  } finally {
    await conexion.end();
  }
  return crearRepositoriosMysql(config.db);
}
