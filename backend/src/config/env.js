import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const DATA_SOURCES = ['memory', 'mysql'];
const ENVIRONMENTS = ['development', 'production', 'test'];

/** Carga backend/.env si existe. Las variables ya definidas en el sistema tienen prioridad. */
export function loadEnvFile(file = path.join(BACKEND_ROOT, '.env')) {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

function toInt(value, fallback, name, errors) {
  if (value === undefined || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    errors.push(`${name} debe ser un número entero positivo (valor recibido: "${value}").`);
    return fallback;
  }
  return number;
}

function toBool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['true', '1', 'yes', 'si', 'sí'].includes(String(value).toLowerCase());
}

function resolveDir(value) {
  if (!value) return null;
  const dir = path.resolve(BACKEND_ROOT, value);
  return fs.existsSync(dir) && fs.statSync(dir).isDirectory() ? dir : null;
}

/**
 * Lee y valida la configuración. Si algo está mal, falla al arrancar con un mensaje claro
 * en lugar de fallar más tarde con un error confuso.
 */
/**
 * Revisa la configuración antes de un piloto o demo (NODE_ENV=production o AUTH_REQUERIDA=true) y
 * devuelve avisos de lo que quedó inseguro. No impide arrancar: el servidor los muestra al iniciar.
 */
export function avisosDeSeguridad(config) {
  const piloto = config.env === 'production' || config.auth.requerida;
  if (!piloto) return [];
  const avisos = [];
  if (!config.auth.requerida) avisos.push('AUTH_REQUERIDA=false en producción: cualquiera puede usar las rutas del personal sin iniciar sesión.');
  if (!config.auth.secretoFijo) avisos.push('Sin AUTH_SECRETO fijo: todas las sesiones se cierran cada vez que el servidor se reinicia.');
  if (config.corsOrigins.includes('*')) avisos.push('CORS_ORIGINS=*: cualquier página web puede llamar a la API. Pon las direcciones reales del frontend.');
  if (config.dataSource === 'memory') avisos.push('DATA_SOURCE=memory: los pedidos se pierden al reiniciar y las cuentas son las de demostración.');
  if (config.dataSource === 'mysql' && config.db.user === 'root') avisos.push('DB_USER=root: el backend debería usar un usuario con permisos mínimos (devora_app).');
  return avisos;
}

export function readConfig(env = process.env) {
  const errors = [];

  const nodeEnv = env.NODE_ENV || 'development';
  if (!ENVIRONMENTS.includes(nodeEnv)) errors.push(`NODE_ENV debe ser uno de: ${ENVIRONMENTS.join(', ')}.`);

  const dataSource = (env.DATA_SOURCE || 'memory').toLowerCase();
  if (!DATA_SOURCES.includes(dataSource)) errors.push(`DATA_SOURCE debe ser uno de: ${DATA_SOURCES.join(', ')}.`);

  const corsOrigins = (env.CORS_ORIGINS || '*')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const db = {
    host: env.DB_HOST || 'localhost',
    port: toInt(env.DB_PORT, 3306, 'DB_PORT', errors),
    user: env.DB_USER || '',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || '',
    connectionLimit: toInt(env.DB_CONNECTION_LIMIT, 10, 'DB_CONNECTION_LIMIT', errors),
  };
  if (dataSource === 'mysql') {
    if (!db.user) errors.push('DB_USER es obligatorio cuando DATA_SOURCE=mysql.');
    if (!db.database) errors.push('DB_NAME es obligatorio cuando DATA_SOURCE=mysql.');
  }

  // Segundo parcial: login y permisos por rol. Con AUTH_REQUERIDA=false (desarrollo) las rutas aceptan
  // llamadas sin token para no bloquear a quien conecta su vista; un token recibido se valida igual.
  const authRequerida = toBool(env.AUTH_REQUERIDA, false);
  let authSecreto = env.AUTH_SECRETO || '';
  const secretoFijo = Boolean(authSecreto);
  if (authSecreto && authSecreto.length < 32) errors.push('AUTH_SECRETO debe tener al menos 32 caracteres.');
  if (!authSecreto) {
    if (nodeEnv === 'production' && authRequerida) errors.push('AUTH_SECRETO es obligatorio en producción con AUTH_REQUERIDA=true.');
    // Sin secreto fijo se genera uno al arrancar: los tokens dejan de valer al reiniciar el servidor.
    authSecreto = crypto.randomBytes(32).toString('base64url');
  }
  const tokenHoras = toInt(env.AUTH_TOKEN_HORAS, 12, 'AUTH_TOKEN_HORAS', errors);
  // Límite de intentos de login: tras LOGIN_MAX_INTENTOS fallos se bloquea LOGIN_BLOQUEO_MINUTOS.
  const loginMaxIntentos = toInt(env.LOGIN_MAX_INTENTOS, 5, 'LOGIN_MAX_INTENTOS', errors);
  const loginBloqueoMinutos = toInt(env.LOGIN_BLOQUEO_MINUTOS, 15, 'LOGIN_BLOQUEO_MINUTOS', errors);
  if (loginMaxIntentos < 1) errors.push('LOGIN_MAX_INTENTOS debe ser al menos 1.');
  if (loginBloqueoMinutos < 1) errors.push('LOGIN_BLOQUEO_MINUTOS debe ser al menos 1.');

  if (errors.length) {
    const error = new Error(`Configuración inválida:\n- ${errors.join('\n- ')}`);
    error.code = 'CONFIG_INVALIDA';
    throw error;
  }

  return Object.freeze({
    env: nodeEnv,
    port: toInt(env.PORT, 3000, 'PORT', []),
    dataSource,
    corsOrigins,
    logRequests: toBool(env.LOG_REQUESTS, nodeEnv !== 'test'),
    db: Object.freeze(db),
    auth: Object.freeze({
      requerida: authRequerida, secreto: authSecreto, secretoFijo, duracionMs: tokenHoras * 3600 * 1000,
      loginMaxIntentos, loginBloqueoMs: loginBloqueoMinutos * 60 * 1000,
    }),
    staticDirs: Object.freeze({
      frontend: resolveDir(env.FRONTEND_DIR),
      panel: resolveDir(env.PANEL_DIR),
    }),
  });
}
