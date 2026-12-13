import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';
import { MODALIDADES_PAGO, totalDePedidos } from './mesero.service.js';
import { parseMesaId, parseNombre, parsePositiveId, requireBody } from '../domain/validators.js';

/** Registro e identificación de comensales dentro de una mesa. */
export class ComensalService {
  /**
   * @param {{ comensales: import('../repositories/contrato.js').ComensalRepository }} repos
   * @param {{ mesaService: import('./mesa.service.js').MesaService }} servicios
   */
  constructor({ comensales, pedidos }, { mesaService, sesionService, meseroService }) {
    this.comensales = comensales;
    this.pedidos = pedidos;
    this.meseroService = meseroService;
    this.mesaService = mesaService;
    this.sesionService = sesionService;
  }

  /** Registra al comensal en una mesa abierta. Solo se guarda su nombre (privacidad, RNF-04). */
  async registrar(body) {
    const datos = requireBody(body);
    const mesaId = parseMesaId(datos.mesaId);
    const nombre = parseNombre(datos.nombre);
    await this.mesaService.obtenerAbierta(mesaId);
    // Segundo parcial: el comensal entra a la sesión abierta de la mesa (o la abre) y, si con él
    // la mesa llega a su capacidad, se completa y se asigna mesero en la misma operación (R3, R4).
    const sesion = await this.sesionService?.abrirParaComensal(mesaId);
    const comensal = await this.comensales.crear({ mesaId, nombre, sesionId: sesion?.id ?? null });
    if (sesion) await this.sesionService.revisarCapacidad(sesion.id);
    return comensal;
  }

  async obtener(id) {
    const comensalId = parsePositiveId(id, 'id', 'el comensal');
    const comensal = await this.comensales.buscarPorId(comensalId);
    if (!comensal) throw new NotFoundError(`El comensal ${comensalId} no existe.`);
    return comensal;
  }

  /**
   * Cuenta individual: sus pedidos con el estado de cada plato y su total (sin líneas canceladas).
   * La ve el propio comensal, el mesero que atiende su mesa o el administrador.
   */
  async cuenta(usuario, id) {
    const comensal = await this.obtener(id);
    await this.#exigirAcceso(usuario, comensal);
    const pedidos = (await this.pedidos.listar({ comensalId: comensal.id }))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);
    return {
      comensalId: comensal.id,
      nombre: comensal.nombre,
      mesaId: comensal.mesaId,
      sesionId: comensal.sesionId ?? null,
      modalidadPago: comensal.modalidadPago ?? 'sin_definir',
      pagoDemoEstado: comensal.pagoDemoEstado ?? 'pendiente',
      pedidos: pedidos.map((p) => ({
        id: p.id, estado: p.estado, fecha: p.fecha, total: totalDePedidos([p]),
        detalles: p.detalles.map(({ detalleId, productoId, nombre, cantidad, precio, subtotal, estado }) => ({
          detalleId, productoId, nombre, cantidad, precio, subtotal, estado,
        })),
      })),
      total: totalDePedidos(pedidos),
    };
  }

  /** El comensal declara cómo piensa pagar (efectivo / QR simulado). Es solo una intención. */
  async cambiarModalidad(usuario, id, body) {
    const comensal = await this.obtener(id);
    if (usuario && !(usuario.rol === 'admin' || (usuario.rol === 'comensal' && Number(usuario.comensalId) === comensal.id))) {
      throw new ForbiddenError('Solo el propio comensal puede declarar su forma de pago.');
    }
    const { modalidadPago } = requireBody(body);
    if (!MODALIDADES_PAGO.includes(modalidadPago)) {
      throw new ValidationError(`La modalidad debe ser una de: ${MODALIDADES_PAGO.join(', ')}.`, [
        { campo: 'modalidadPago', mensaje: 'Elige efectivo o QR (simulado).' },
      ]);
    }
    if (comensal.pagoDemoEstado === 'registrado_demo') {
      throw new ConflictError('Tu pago ya fue registrado por el mesero; ya no se puede cambiar la forma de pago.', 'PAGO_REGISTRADO');
    }
    const actualizado = await this.comensales.actualizarPago(comensal.id, { modalidadPago });
    return { comensalId: comensal.id, modalidadPago: actualizado.modalidadPago, simulado: true };
  }

  async #exigirAcceso(usuario, comensal) {
    if (!usuario || usuario.rol === 'admin') return;
    if (usuario.rol === 'comensal' && Number(usuario.comensalId) === comensal.id) return;
    if (usuario.rol === 'mesero' && await this.meseroService.atiende(usuario.meseroId, comensal.sesionId)) return;
    throw new ForbiddenError('No puedes ver la cuenta de este comensal.');
  }

  /** Comprueba que el comensal exista y pertenezca a la mesa indicada. */
  async obtenerDeMesa(comensalId, mesaId) {
    const comensal = await this.obtener(comensalId);
    if (comensal.mesaId !== mesaId) {
      throw new ConflictError('El comensal no pertenece a esta mesa. Vuelve a escanear el QR de tu mesa.', 'COMENSAL_OTRA_MESA');
    }
    return comensal;
  }
}
