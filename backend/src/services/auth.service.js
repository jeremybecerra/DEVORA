import { UnauthorizedError, ValidationError } from '../domain/errors.js';
import { ROLES, firmarToken, verificarClave, verificarToken } from '../domain/seguridad.js';
import { requireBody } from '../domain/validators.js';

const CREDENCIALES_INVALIDAS = 'Usuario o clave incorrectos.';

/**
 * Login del personal (admin, cocina, mesero) y tokens de los comensales.
 * El token lleva el rol y, según el caso, meseroId o comensalId: el servidor nunca confía en
 * un id enviado en la URL para decidir de quién son los datos (rutas /me).
 */
export class AuthService {
  /** @param {{ usuarios: { buscarPorUsuario: Function } }} repos */
  constructor({ usuarios }, { auth }) {
    this.usuarios = usuarios;
    this.config = auth;
  }

  get requerida() {
    return this.config.requerida;
  }

  async login(body) {
    const { usuario, clave } = requireBody(body);
    if (typeof usuario !== 'string' || !usuario.trim() || typeof clave !== 'string' || !clave || usuario.length > 60 || clave.length > 200) {
      throw new ValidationError('Escribe tu usuario y tu clave.', [{ campo: 'usuario', mensaje: 'Escribe tu usuario y tu clave.' }]);
    }
    const cuenta = await this.usuarios.buscarPorUsuario(usuario.trim().toLowerCase());
    // Mismo mensaje si el usuario no existe, la clave no coincide o la cuenta está inactiva.
    if (!cuenta || !cuenta.activo || !verificarClave(clave, cuenta.claveHash)) throw new UnauthorizedError(CREDENCIALES_INVALIDAS);
    const perfil = { rol: cuenta.rol, nombre: cuenta.nombre, usuarioId: cuenta.id, meseroId: cuenta.meseroId ?? null };
    const { token, expiraEn } = firmarToken(perfil, this.config.secreto, this.config.duracionMs);
    return { token, ...perfil, expiraEn };
  }

  /** Token del comensal, emitido al registrarse en la mesa. */
  tokenComensal(comensal) {
    return firmarToken({
      rol: ROLES.COMENSAL, nombre: comensal.nombre, comensalId: comensal.id,
      mesaId: comensal.mesaId, sesionId: comensal.sesionId ?? null,
    }, this.config.secreto, this.config.duracionMs).token;
  }

  /** Payload del token o UnauthorizedError si es inválido o venció. */
  verificar(token) {
    const payload = verificarToken(token, this.config.secreto);
    if (!payload || !Object.values(ROLES).includes(payload.rol)) {
      throw new UnauthorizedError('Tu sesión venció o no es válida. Vuelve a iniciar sesión.');
    }
    const { exp, ...perfil } = payload;
    return { ...perfil, expiraEn: new Date(exp).toISOString() };
  }
}
