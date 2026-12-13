// Genera el hash de una clave para la tabla usuarios_personal (MySQL).
// Uso: node scripts/hash-clave.js <clave>
import { hashClave } from '../src/domain/seguridad.js';

const clave = process.argv[2];
if (!clave || clave.length < 8) {
  console.error('Uso: node scripts/hash-clave.js <clave de al menos 8 caracteres>');
  process.exit(1);
}
console.log(hashClave(clave));
