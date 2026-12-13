import crypto from 'node:crypto';

/**
 * Claves y tokens sin dependencias externas (módulo crypto de Node).
 * - Claves: scrypt con sal aleatoria, formato "scrypt$<sal>$<hash>" (nunca se guardan en texto).
 * - Tokens: payload JSON en base64url + firma HMAC-SHA256, con vencimiento ("exp", en ms).
 */

const LARGO_HASH = 32;

export function hashClave(clave) {
  const sal = crypto.randomBytes(16).toString('base64url');
  const hash = crypto.scryptSync(clave, sal, LARGO_HASH).toString('base64url');
  return `scrypt$${sal}$${hash}`;
}

export function verificarClave(clave, guardado) {
  const [algoritmo, sal, hash] = String(guardado ?? '').split('$');
  if (algoritmo !== 'scrypt' || !sal || !hash) return false;
  const esperado = Buffer.from(hash, 'base64url');
  const calculado = crypto.scryptSync(String(clave), sal, esperado.length || LARGO_HASH);
  return esperado.length === calculado.length && crypto.timingSafeEqual(esperado, calculado);
}

const firmar = (texto, secreto) => crypto.createHmac('sha256', secreto).update(texto).digest('base64url');

export function firmarToken(payload, secreto, duracionMs, ahora = Date.now()) {
  const exp = ahora + duracionMs;
  const cuerpo = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  return { token: `${cuerpo}.${firmar(cuerpo, secreto)}`, expiraEn: new Date(exp).toISOString() };
}

/** Devuelve el payload si la firma es válida y no venció; si no, null. */
export function verificarToken(token, secreto, ahora = Date.now()) {
  const [cuerpo, firma, ...resto] = String(token ?? '').split('.');
  if (!cuerpo || !firma || resto.length) return null;
  const esperada = Buffer.from(firmar(cuerpo, secreto));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !crypto.timingSafeEqual(esperada, recibida)) return null;
  try {
    const payload = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'));
    return Number.isFinite(payload.exp) && payload.exp > ahora ? payload : null;
  } catch {
    return null;
  }
}

export const ROLES = Object.freeze({ COMENSAL: 'comensal', MESERO: 'mesero', COCINA: 'cocina', ADMIN: 'admin' });
