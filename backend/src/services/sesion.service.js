import { ConflictError, NotFoundError, ValidationError } from '../domain/errors.js';
import { estadoDe } from '../domain/estados.js';
import { ESTADOS_DETALLE_TERMINADOS, ESTADOS_SESION, MOTIVO_MAX, elegirMesero } from '../domain/sesiones.js';
import { parsePositiveId, requireBody } from '../domain/validators.js';

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

/**
 * Sesiones de mesa y meseros (segundo parcial):
 * - El primer comensal abre la sesión; abrir el QR no dispara nada (R3).
 * - Al llegar a la capacidad, o si el administrador lo confirma, la sesión pasa a "completa"
 *   y se asigna el mesero activo con menos mesas (R4). Sin meseros, queda completa y sin mesero (R7).
 * - El administrador puede reasignar dejando historial y cerrar la sesión cuando todo se entregó.
 */
export class SesionService {
  constructor({ sesiones, meseros, pedidos, mesas }, { mesaService }) {
    this.sesiones = sesiones;
    this.meseros = meseros;
    this.pedidos = pedidos;
    this.mesas = mesas;
    this.mesaService = mesaService;
  }

  /** Sesión abierta de la mesa (la crea si no hay). null si la fuente de datos aún no tiene sesiones. */
  async abrirParaComensal(mesaId) {
    return this.sesiones.obtenerOCrearAbierta(mesaId);
  }

  /** Se llama después de registrar un comensal: si la mesa se llenó, la completa y asigna mesero. */
  async revisarCapacidad(sesionId) {
    const sesion = await this.sesiones.buscarPorId(sesionId);
    if (sesion && sesion.estado === ESTADOS_SESION.FORMANDO && sesion.personas >= sesion.capacidad) {
      return this.#completarYAsignar(sesion.id);
    }
    return sesion;
  }

  async obtener(id) {
    const sesionId = parsePositiveId(id, 'id', 'la sesión');
    const sesion = await this.sesiones.buscarPorId(sesionId);
    if (!sesion) throw new NotFoundError(`La sesión ${sesionId} no existe.`);
    return sesion;
  }

  /** Confirmación manual del administrador: "mesa completa / lista para atención". */
  async completar(id) {
    const sesion = await this.#obtenerAbierta(id);
    return this.#completarYAsignar(sesion.id);
  }

  /** Reasignación manual: cierra la asignación anterior y abre otra (queda en el historial). */
  async reasignar(id, body) {
    const datos = requireBody(body);
    const meseroId = parsePositiveId(datos.meseroId, 'meseroId', 'el mesero');
    const motivo = parseMotivo(datos.motivo);
    const sesion = await this.#obtenerAbierta(id);
    const mesero = await this.meseros.buscarPorId(meseroId);
    if (!mesero) throw new NotFoundError(`El mesero ${meseroId} no existe.`);
    if (!mesero.activo) throw new ConflictError(`${mesero.nombre} no está disponible.`, 'SIN_MESERO_DISPONIBLE');
    if (sesion.mesero?.id === meseroId) return sesion;
    return this.sesiones.reasignar(sesion.id, { meseroId, motivo });
  }

  async historial(id) {
    const sesion = await this.obtener(id);
    return this.sesiones.historial(sesion.id);
  }

  /** Cierra la sesión (el grupo se fue). No se permite si quedan platos sin entregar ni cancelar. */
  async cerrar(id) {
    const sesion = await this.#obtenerAbierta(id);
    const pedidos = await this.pedidos.listar({ sesionId: sesion.id });
    const pendientes = pedidos.flatMap((p) => p.detalles).filter((d) => !ESTADOS_DETALLE_TERMINADOS.includes(estadoDe(d)));
    if (pendientes.length) {
      throw new ConflictError(`Quedan ${pendientes.length} plato(s) sin entregar ni cancelar en esta mesa.`, 'PEDIDOS_PENDIENTES');
    }
    return this.sesiones.cerrar(sesion.id);
  }

  /** Panel: cada mesa con su sesión abierta, su mesero y cuántos pedidos siguen activos. */
  async ocupacion() {
    const [mesas, abiertas] = await Promise.all([this.mesas.listar(), this.sesiones.listarAbiertas()]);
    return Promise.all(mesas.map(async (mesa) => {
      const sesion = abiertas.find((s) => s.mesaId === mesa.id) ?? null;
      const pedidos = sesion ? await this.pedidos.listar({ sesionId: sesion.id }) : [];
      return {
        mesaId: mesa.id,
        nombre: mesa.nombre,
        estadoMesa: mesa.estado,
        capacidad: mesa.capacidad ?? null,
        sesion: sesion && {
          id: sesion.id, estado: sesion.estado, personas: sesion.personas, creadaEn: sesion.creadaEn,
        },
        mesero: sesion?.mesero ?? null,
        pedidosActivos: pedidos.filter((p) => !['entregado', 'cancelado'].includes(p.estado)).length,
      };
    }));
  }

  async listarMeseros() {
    return this.meseros.listar();
  }

  async #completarYAsignar(sesionId) {
    await this.sesiones.marcarCompleta(sesionId);
    return this.sesiones.asignarAutomaticamente(sesionId, elegirMesero);
  }

  async #obtenerAbierta(id) {
    const sesion = await this.obtener(id);
    if (sesion.estado === ESTADOS_SESION.CERRADA) {
      throw new ConflictError('La sesión de esta mesa ya está cerrada.', 'SESION_CERRADA');
    }
    return sesion;
  }
}

function parseMotivo(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new ValidationError('El motivo debe ser texto.', [{ campo: 'motivo', mensaje: 'El motivo debe ser texto.' }]);
  const motivo = value.trim().replace(/\s+/g, ' ');
  if (motivo.length > MOTIVO_MAX || CONTROL_CHARS.test(motivo)) {
    throw new ValidationError(`El motivo debe tener como máximo ${MOTIVO_MAX} caracteres.`, [{ campo: 'motivo', mensaje: `Máximo ${MOTIVO_MAX} caracteres.` }]);
  }
  return motivo || null;
}
