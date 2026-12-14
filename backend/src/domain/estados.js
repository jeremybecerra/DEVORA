/**
 * Estados por detalle (segundo parcial). La unidad de preparación es la línea completa de un pedido:
 * cocina la mueve hasta "listo" y el mesero hasta "entregado". El estado del pedido ya no se cambia
 * a mano: se calcula siempre a partir de sus detalles, así nunca se contradicen.
 */
export const ESTADOS_DETALLE = Object.freeze({
  PENDIENTE: 'pendiente',
  EN_PREPARACION: 'en_preparacion',
  LISTO: 'listo',
  RECOGIDO: 'recogido',
  ENTREGADO: 'entregado',
  CANCELADO: 'cancelado',
});

/** Orden de avance: sirve para saber si un detalle "ya pasó" por un estado. */
const ORDEN = ['pendiente', 'en_preparacion', 'listo', 'recogido', 'entregado'];

/** Lo que cocina puede hacer con un detalle. */
export const TRANSICIONES_COCINA = Object.freeze({
  pendiente: ['en_preparacion'],
  en_preparacion: ['listo'],
});

/** Estados que se ven en la cola de cocina. */
export const ESTADOS_COLA_COCINA = Object.freeze(['pendiente', 'en_preparacion', 'listo']);

/** Hora que se registra al llegar a cada estado. */
export const CAMPO_HORA_ESTADO = Object.freeze({
  en_preparacion: 'preparacionIniciadaEn',
  listo: 'listoEn',
  recogido: 'recogidoEn',
  entregado: 'entregadoEn',
});

/** Los registros del primer parcial no tienen estado por detalle: se tratan como pendientes. */
export const estadoDe = (detalle) => detalle.estado ?? ESTADOS_DETALLE.PENDIENTE;

export const todosPendientes = (detalles) => detalles.every((d) => estadoDe(d) === ESTADOS_DETALLE.PENDIENTE);

/**
 * Estado general del pedido a partir de sus detalles (sin contar los cancelados):
 * todos cancelados → cancelado · todos entregados → entregado · todos listos o más → listo ·
 * alguno empezó → en_preparacion · todos pendientes → recibido.
 */
export function calcularEstadoPedido(detalles) {
  const activos = detalles.map(estadoDe).filter((estado) => estado !== ESTADOS_DETALLE.CANCELADO);
  if (activos.length === 0) return 'cancelado';
  const nivel = (estado) => ORDEN.indexOf(estado);
  if (activos.every((estado) => estado === 'entregado')) return 'entregado';
  if (activos.every((estado) => nivel(estado) >= nivel('listo'))) return 'listo';
  if (activos.some((estado) => nivel(estado) > nivel('pendiente'))) return 'en_preparacion';
  return 'recibido';
}
