import {
  ConcurrencyError, ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError,
} from '../domain/errors.js';
import { estadoDe } from '../domain/estados.js';
import { sumAmounts } from '../domain/money.js';
import { ESTADOS_SESION } from '../domain/sesiones.js';
import { parsePositiveId, requireBody } from '../domain/validators.js';

/** Lo que el mesero puede hacer con un plato listo (R5). listo → entregado directo guarda ambas horas. */
const TRANSICIONES_MESERO = Object.freeze({
  listo: ['recogido', 'entregado'],
  recogido: ['entregado'],
});
const ESTADOS_PLATO_LISTO = ['listo', 'recogido'];
export const MODALIDADES_PAGO = Object.freeze(['sin_definir', 'efectivo', 'qr_simulado']);

/** Total de un comensal: sus pedidos no cancelados, sin contar líneas canceladas. */
export function totalDePedidos(pedidos) {
  const subtotales = pedidos.flatMap((p) => p.detalles)
    .filter((d) => estadoDe(d) !== 'cancelado')
    .map((d) => d.subtotal);
  return sumAmounts(subtotales);
}

/**
 * Vista del mesero (segundo parcial). El mesero se identifica SOLO por su token (rutas /me):
 * ve únicamente las mesas que el servidor le asignó, recoge y entrega platos listos y registra
 * pagos simulados. No cambia precios ni confirma cobros reales.
 */
export class MeseroService {
  constructor({ sesiones, comensales, pedidos, mesas }) {
    this.sesiones = sesiones;
    this.comensales = comensales;
    this.pedidos = pedidos;
    this.mesas = mesas;
  }

  /** Sus mesas con comensales, cuentas, modalidad de pago y cuántos platos esperan ser llevados. */
  async misMesas(usuario) {
    const meseroId = exigirMesero(usuario);
    const [sesiones, mesas] = await Promise.all([this.sesiones.listarDeMesero(meseroId), this.mesas.listar()]);
    return Promise.all(sesiones.map(async (sesion) => {
      const [comensales, pedidos] = await Promise.all([
        this.comensales.listarPorSesion(sesion.id), this.pedidos.listar({ sesionId: sesion.id }),
      ]);
      const cuentas = comensales.map((c) => ({
        comensalId: c.id,
        nombre: c.nombre,
        total: totalDePedidos(pedidos.filter((p) => p.comensalId === c.id)),
        modalidadPago: c.modalidadPago,
        pagoDemoEstado: c.pagoDemoEstado,
      }));
      return {
        sesionId: sesion.id,
        mesaId: sesion.mesaId,
        mesaNombre: mesas.find((m) => m.id === sesion.mesaId)?.nombre ?? sesion.mesaId,
        estado: sesion.estado,
        capacidad: sesion.capacidad,
        personas: sesion.personas,
        asignadaEn: sesion.asignadaEn,
        platosListos: pedidos.flatMap((p) => p.detalles).filter((d) => estadoDe(d) === 'listo').length,
        comensales: cuentas,
        totalMesa: sumAmounts(cuentas.map((c) => c.total)),
      };
    }));
  }

  /** Platos listos o recogidos de sus mesas, del que espera hace más tiempo al más nuevo. */
  async platosListos(usuario) {
    const meseroId = exigirMesero(usuario);
    const sesiones = await this.sesiones.listarDeMesero(meseroId);
    const lineas = [];
    for (const sesion of sesiones) {
      for (const pedido of await this.pedidos.listar({ sesionId: sesion.id })) {
        for (const d of pedido.detalles) {
          if (!ESTADOS_PLATO_LISTO.includes(estadoDe(d))) continue;
          lineas.push({
            detalleId: d.detalleId, pedidoId: pedido.id, mesaId: pedido.mesaId, sesionId: sesion.id,
            comensalId: pedido.comensalId, comensalNombre: pedido.comensalNombre,
            productoId: d.productoId, nombre: d.nombre, cantidad: d.cantidad, estado: d.estado, listoEn: d.listoEn ?? null,
          });
        }
      }
    }
    return lineas.sort((a, b) => String(a.listoEn).localeCompare(String(b.listoEn)) || a.detalleId - b.detalleId);
  }

  /** Recoger / entregar un plato de una de sus mesas. Idempotente como en cocina. */
  async registrarEntrega(usuario, id, body) {
    const meseroId = exigirMesero(usuario);
    const detalleId = parsePositiveId(id, 'id', 'el detalle');
    const { estado } = requireBody(body);
    if (!['recogido', 'entregado'].includes(estado)) {
      throw new ValidationError('El estado debe ser uno de: recogido, entregado.', [{ campo: 'estado', mensaje: 'El mesero solo puede marcar recogido o entregado.' }]);
    }
    for (let intento = 1; ; intento += 1) {
      const linea = await this.pedidos.buscarDetalle(detalleId);
      if (!linea) throw new NotFoundError(`El detalle ${detalleId} no existe.`);
      const pedido = await this.pedidos.buscarPorId(linea.pedidoId);
      await this.#exigirMesaPropia(meseroId, pedido.sesionId);
      if (linea.estado === estado) return linea;
      if (!(TRANSICIONES_MESERO[linea.estado] ?? []).includes(estado)) {
        throw new ConflictError(`No se puede pasar «${linea.nombre}» de «${linea.estado}» a «${estado}».`, 'TRANSICION_INVALIDA');
      }
      try {
        if (linea.estado === 'listo' && estado === 'entregado') {
          // Entrega directa: se registra también la hora de recogida.
          await this.pedidos.actualizarEstadoDetalle(detalleId, 'recogido', 'listo');
          return await this.pedidos.actualizarEstadoDetalle(detalleId, 'entregado', 'recogido');
        }
        return await this.pedidos.actualizarEstadoDetalle(detalleId, estado, linea.estado);
      } catch (error) {
        if (!(error instanceof ConcurrencyError) || intento >= 3) throw error;
      }
    }
  }

  /** Marca el pago de un comensal como registrado en la simulación. No mueve dinero. */
  async registrarPagoDemo(usuario, id, body) {
    const meseroId = exigirMesero(usuario);
    const comensalId = parsePositiveId(id, 'id', 'el comensal');
    const { estado } = requireBody(body);
    if (estado !== 'registrado_demo') {
      throw new ValidationError('El estado debe ser "registrado_demo".', [{ campo: 'estado', mensaje: 'Solo se puede registrar un pago simulado.' }]);
    }
    const comensal = await this.comensales.buscarPorId(comensalId);
    if (!comensal) throw new NotFoundError(`El comensal ${comensalId} no existe.`);
    await this.#exigirMesaPropia(meseroId, comensal.sesionId);
    const actualizado = await this.comensales.actualizarPago(comensalId, { pagoDemoEstado: 'registrado_demo' });
    return {
      comensalId, modalidadPago: actualizado.modalidadPago, pagoDemoEstado: actualizado.pagoDemoEstado,
      pagoDemoEn: actualizado.pagoDemoEn, simulado: true,
    };
  }

  /** ¿Este mesero atiende la sesión? Lo usa también la cuenta del comensal. */
  async atiende(meseroId, sesionId) {
    if (!sesionId) return false;
    const sesion = await this.sesiones.buscarPorId(sesionId);
    return Boolean(sesion && sesion.estado !== ESTADOS_SESION.CERRADA && sesion.mesero?.id === Number(meseroId));
  }

  async #exigirMesaPropia(meseroId, sesionId) {
    if (!(await this.atiende(meseroId, sesionId))) throw new ForbiddenError('Esta mesa no está asignada a ti.');
  }
}

/** Las rutas /me necesitan saber qué mesero llama: sin token de mesero no hay datos que mostrar. */
function exigirMesero(usuario) {
  if (!usuario) throw new UnauthorizedError('Inicia sesión como mesero.');
  if (usuario.rol !== 'mesero' || !usuario.meseroId) throw new ForbiddenError('Esta vista es solo para meseros.');
  return Number(usuario.meseroId);
}
