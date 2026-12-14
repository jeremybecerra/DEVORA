/**
 * Sesiones de mesa y asignación de meseros (segundo parcial).
 * Una sesión es la visita de un grupo a una mesa: se abre con el primer comensal y se cierra
 * cuando el grupo se va. Una mesa tiene como máximo una sesión abierta y cada sesión como
 * máximo un mesero asignado activo.
 */
export const ESTADOS_SESION = Object.freeze({
  FORMANDO: 'formando',
  COMPLETA: 'completa',
  EN_SERVICIO: 'en_servicio',
  CERRADA: 'cerrada',
});

export const ORIGEN_ASIGNACION = Object.freeze({ AUTOMATICA: 'automatica', MANUAL: 'manual' });

export const CAPACIDAD_POR_DEFECTO = 4;
export const MOTIVO_MAX = 120;

/** Estados de detalle que ya no requieren nada del personal (permiten cerrar la sesión). */
export const ESTADOS_DETALLE_TERMINADOS = Object.freeze(['entregado', 'cancelado']);

/**
 * Regla de asignación automática (R4): el mesero activo con menos mesas activas;
 * si empatan, el de menor id. Devuelve null si no hay ninguno activo (R7).
 * @param {{ id: number, activo: boolean, mesasActivas: number }[]} meseros
 */
export function elegirMesero(meseros) {
  const candidatos = meseros
    .filter((mesero) => mesero.activo)
    .sort((a, b) => a.mesasActivas - b.mesasActivas || a.id - b.id);
  return candidatos[0]?.id ?? null;
}
