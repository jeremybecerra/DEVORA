import { ForbiddenError, UnauthorizedError } from '../domain/errors.js';

/**
 * Lee "Authorization: Bearer <token>". Sin token, req.usuario = null; con token inválido
 * responde 401 siempre (también con AUTH_REQUERIDA=false: un token roto no se ignora).
 */
export function autenticar(authService) {
  return (req, res, next) => {
    const encabezado = req.get('Authorization');
    if (!encabezado) {
      req.usuario = null;
      return next();
    }
    const [tipo, token] = encabezado.split(' ');
    if (tipo !== 'Bearer' || !token) return next(new UnauthorizedError('El encabezado Authorization debe ser "Bearer <token>".'));
    try {
      req.usuario = authService.verificar(token);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

/**
 * Exige uno de los roles indicados. Sin token: con AUTH_REQUERIDA=true responde 401;
 * con false deja pasar (modo desarrollo). Con token de otro rol: 403 en ambos modos.
 */
export function requerirRol(authService, ...roles) {
  return (req, res, next) => {
    if (!req.usuario) return authService.requerida ? next(new UnauthorizedError()) : next();
    if (!roles.includes(req.usuario.rol)) return next(new ForbiddenError());
    return next();
  };
}

/** Si quien llama es un comensal, solo puede actuar sobre sí mismo. */
export function verificarComensalPropio(usuario, comensalId) {
  if (usuario?.rol === 'comensal' && Number(usuario.comensalId) !== Number(comensalId)) {
    throw new ForbiddenError('Solo puedes ver o modificar tus propios pedidos.');
  }
}
