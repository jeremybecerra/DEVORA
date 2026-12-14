import { TooManyRequestsError, UnauthorizedError, ValidationError } from '../domain/errors.js';
import { LimiteIntentos } from '../domain/limite-intentos.js';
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
  constructor({ usuarios }, { auth }, { ahora = Date.now } = {}) {
    this.usuarios = usuarios;
    this.config = auth;
    const maximo = auth.loginMaxIntentos ?? 5;
    const ventanaMs = auth.loginBloqueoMs ?? 15 * 60 * 1000;
    // Dos límites: por usuario desde la misma IP, y uno más amplio por IP (quien prueba muchos usuarios).
    this.porUsuario = new LimiteIntentos({ maximo, ventanaMs, ahora });
    this.porIp = new LimiteIntentos({ maximo: maximo * 4, ventanaMs, ahora });
  }

  get requerida() {
    return this.config.requerida;
  }

  /**
   * @param {object} body { usuario, clave }
   * @param {{ ip?: string }} origen IP de quien intenta (para el límite de intentos)
   */
  async login(body, { ip = 'desconocida' } = {}) {
    const { usuario, clave } = requireBody(body);
    if (typeof usuario !== 'string' || !usuario.trim() || typeof clave !== 'string' || !clave || usuario.length > 60 || clave.length > 200) {
      throw new ValidationError('Escribe tu usuario y tu clave.', [{ campo: 'usuario', mensaje: 'Escribe tu usuario y tu clave.' }]);
    }
    const nombre = usuario.trim().toLowerCase();
    const claveUsuario = `${nombre}|${ip}`;
    // Bloqueado: se responde 429 sin revisar la clave, aunque esta vez sea correcta.
    const espera = Math.max(this.porUsuario.segundosBloqueado(claveUsuario), this.porIp.segundosBloqueado(ip));
    if (espera) throw new TooManyRequestsError(espera);

    const cuenta = await this.usuarios.buscarPorUsuario(nombre);
    // Mismo mensaje si el usuario no existe, la clave no coincide o la cuenta está inactiva.
    if (!cuenta || !cuenta.activo || !verificarClave(clave, cuenta.claveHash)) {
      this.porUsuario.registrarFallo(claveUsuario);
      this.porIp.registrarFallo(ip);
      throw new UnauthorizedError(CREDENCIALES_INVALIDAS);
    }
    this.porUsuario.reiniciar(claveUsuario);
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
