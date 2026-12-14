import { ConcurrencyError, ConflictError, NotFoundError, ValidationError } from '../domain/errors.js';
import { TRANSICIONES_COCINA } from '../domain/estados.js';
import { parsePositiveId, requireBody } from '../domain/validators.js';

const ESTADOS_PERMITIDOS = ['en_preparacion', 'listo'];

/**
 * Cola de cocina (segundo parcial). Los pedidos aparecen aquí apenas el comensal los confirma,
 * sin pasos del mesero. Cocina mueve cada detalle pendiente → en_preparacion → listo;
 * no ve importes ni puede marcar entregas o pagos.
 */
export class CocinaService {
  /** @param {{ pedidos: import('../repositories/contrato.js').PedidoRepository }} repos */
  constructor({ pedidos }) {
    this.pedidos = pedidos;
  }

  /** Detalles pendientes, en preparación y listos, del más antiguo al más nuevo. */
  async cola() {
    return this.pedidos.listarDetallesCocina();
  }

  /**
   * Cambia el estado de un detalle. Es idempotente: pedir el estado en el que ya está responde
   * el detalle sin error (dos personas tocando el mismo botón no generan un fallo).
   */
  async cambiarEstado(id, body) {
    const detalleId = parsePositiveId(id, 'id', 'el detalle');
    const { estado } = requireBody(body);
    if (!ESTADOS_PERMITIDOS.includes(estado)) {
      throw new ValidationError(`El estado debe ser uno de: ${ESTADOS_PERMITIDOS.join(', ')}.`, [
        { campo: 'estado', mensaje: `Cocina solo puede marcar: ${ESTADOS_PERMITIDOS.join(', ')}.` },
      ]);
    }

    for (let intento = 1; ; intento += 1) {
      const detalle = await this.pedidos.buscarDetalle(detalleId);
      if (!detalle) throw new NotFoundError(`El detalle ${detalleId} no existe.`);
      if (detalle.estado === estado) return detalle;
      if (!(TRANSICIONES_COCINA[detalle.estado] ?? []).includes(estado)) {
        throw new ConflictError(`No se puede pasar «${detalle.nombre}» de «${detalle.estado}» a «${estado}».`, 'TRANSICION_INVALIDA');
      }
      try {
        return await this.pedidos.actualizarEstadoDetalle(detalleId, estado, detalle.estado);
      } catch (error) {
        if (!(error instanceof ConcurrencyError) || intento >= 3) throw error;
      }
    }
  }
}
