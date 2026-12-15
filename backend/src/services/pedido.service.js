import { ConcurrencyError, ConflictError, NotFoundError } from '../domain/errors.js';
import { lineSubtotal, sumAmounts } from '../domain/money.js';
import { todosPendientes } from '../domain/estados.js';
import { ESTADOS_PEDIDO, ESTADOS_PEDIDO_EDITABLES, RULES } from '../domain/rules.js';
import {
  parseEstadoPedido, parseIdempotencyKey, parseItems, parseMesaId, parsePositiveId, requireBody,
} from '../domain/validators.js';

const AGREGADO_TTL_MS = 10 * 60 * 1000;

/** Reglas de negocio de los pedidos individuales: crear, consultar, ampliar y cambiar de estado. */
export class PedidoService {
  /**
   * @param {{ pedidos: import('../repositories/contrato.js').PedidoRepository }} repos
   * @param {{ mesaService: import('./mesa.service.js').MesaService,
   *           comensalService: import('./comensal.service.js').ComensalService,
   *           productoService: import('./producto.service.js').ProductoService }} servicios
   */
  constructor({ pedidos }, { mesaService, comensalService, productoService, sesionService }) {
    this.pedidos = pedidos;
    this.sesionService = sesionService;
    this.mesaService = mesaService;
    this.comensalService = comensalService;
    this.productoService = productoService;
    // Agregados recientes por Idempotency-Key: un reintento por mala señal no suma dos veces.
    this.agregadosRecientes = new Map();
  }

  /**
   * Crea el pedido de un comensal (criterio CA-01: pedido válido se registra con su total).
   * Devuelve { pedido, creado }: creado=false cuando la misma clave de idempotencia ya registró
   * un pedido, así un doble toque no duplica nada (CA-07).
   * La clave se guarda junto al id del comensal: si otro comensal usa la misma clave,
   * no recibe un pedido ajeno, sino que se crea el suyo.
   */
  async crear(body, { claveIdempotencia: claveRecibida } = {}) {
    const datos = requireBody(body);
    const mesaId = parseMesaId(datos.mesaId);
    const comensalId = parsePositiveId(datos.comensalId, 'comensalId', 'el comensal');
    const items = parseItems(datos.items);
    const clave = parseIdempotencyKey(claveRecibida);
    const claveIdempotencia = clave ? `${comensalId}:${clave}` : null;

    if (claveIdempotencia) {
      const existente = await this.pedidos.buscarPorClaveIdempotencia(claveIdempotencia);
      if (existente) return { pedido: existente, creado: false };
    }

    await this.mesaService.obtenerAbierta(mesaId);
    const comensal = await this.comensalService.obtenerDeMesa(comensalId, mesaId);
    const sesionId = comensal.sesionId ?? null;
    if (sesionId && this.sesionService) {
      const sesion = await this.sesionService.obtener(sesionId);
      if (sesion.estado === 'cerrada') {
        throw new ConflictError('La visita a esta mesa ya terminó. Vuelve a escanear el QR para registrarte.', 'SESION_CERRADA');
      }
    }
    const detalles = await this.#armarDetalles(items);

    const pedido = await this.pedidos.crear({
      mesaId,
      comensalId,
      sesionId,
      estado: ESTADOS_PEDIDO.RECIBIDO,
      detalles,
      total: sumAmounts(detalles.map((detalle) => detalle.subtotal)),
      claveIdempotencia,
    });
    // yaExistia: dos envíos simultáneos con la misma clave; el repositorio devolvió el del otro.
    return { pedido, creado: pedido.yaExistia !== true };
  }

  async obtener(id) {
    const pedidoId = parsePositiveId(id, 'id', 'el pedido');
    const pedido = await this.pedidos.buscarPorId(pedidoId);
    if (!pedido) throw new NotFoundError(`El pedido ${pedidoId} no existe.`);
    return pedido;
  }

  /** Lista para el panel del restaurante; opcionalmente filtrada por mesa y por estado. */
  async listar({ mesaId, estado } = {}) {
    const filtros = {};
    if (mesaId !== undefined && mesaId !== '') {
      filtros.mesaId = (await this.mesaService.obtener(mesaId)).id;
    }
    if (estado !== undefined && estado !== '') filtros.estado = parseEstadoPedido(estado);
    return this.pedidos.listar(filtros);
  }

  /**
   * Agrega productos a un pedido existente; si un producto ya estaba, suma la cantidad.
   * Si otra solicitud modificó el pedido al mismo tiempo, se vuelve a leer y se reintenta,
   * así ningún producto agregado se pierde.
   */
  /**
   * Agrega productos a un pedido pendiente. Con Idempotency-Key, repetir la misma solicitud
   * (doble toque o reintento tras un corte de red) devuelve el resultado de la primera sin volver
   * a sumar. Las claves se recuerdan AGREGADO_TTL_MS en memoria (no sobreviven a un reinicio).
   */
  async agregarItems(id, body, { claveIdempotencia: claveRecibida } = {}) {
    const pedidoId = parsePositiveId(id, 'id', 'el pedido');
    const items = parseItems(requireBody(body).items);
    const clave = parseIdempotencyKey(claveRecibida);
    const agregar = () => this.#conReintentos(async () => {
      const pedido = await this.obtener(pedidoId);
      return this.#aplicarItems(pedido, items);
    });
    if (!clave) return agregar();

    const ahora = Date.now();
    for (const [k, registro] of this.agregadosRecientes) if (registro.expira <= ahora) this.agregadosRecientes.delete(k);
    const llave = `${pedidoId}:${clave}`;
    const previo = this.agregadosRecientes.get(llave);
    if (previo) return previo.resultado;
    // Se guarda la promesa en seguida: dos reintentos simultáneos esperan la misma operación.
    const resultado = agregar();
    this.agregadosRecientes.set(llave, { resultado, expira: ahora + AGREGADO_TTL_MS });
    resultado.catch(() => this.agregadosRecientes.delete(llave)); // si falló, se puede reintentar
    return resultado;
  }

  async #aplicarItems(pedido, items) {
    if (!ESTADOS_PEDIDO_EDITABLES.includes(pedido.estado)) {
      throw new ConflictError(`El pedido está «${pedido.estado}» y ya no admite productos nuevos. Haz un pedido nuevo.`, 'PEDIDO_CERRADO');
    }
    // Regla R8: si cocina ya empezó alguna línea, no se toca el pedido (no se pisa su estado).
    if (!todosPendientes(pedido.detalles)) {
      throw new ConflictError('La cocina ya empezó a preparar este pedido. Haz un pedido nuevo para agregar productos.', 'PEDIDO_CERRADO');
    }
    await this.mesaService.obtenerAbierta(pedido.mesaId);

    const cantidades = new Map(pedido.detalles.map((detalle) => [detalle.productoId, detalle.cantidad]));
    for (const { productoId, cantidad } of items) {
      const nueva = (cantidades.get(productoId) || 0) + cantidad;
      if (nueva > RULES.cantidadMaxPorProducto) {
        throw new ConflictError(`No se pueden pedir más de ${RULES.cantidadMaxPorProducto} unidades del mismo producto.`, 'CANTIDAD_MAXIMA');
      }
      cantidades.set(productoId, nueva);
    }

    // Se recalculan todas las líneas con el precio vigente de los productos que se agregan;
    // las líneas que no cambian conservan el precio con el que se pidieron.
    const nuevos = new Set(items.map((item) => item.productoId));
    const productos = await this.productoService.obtenerDisponibles([...nuevos]);
    const detalles = [...cantidades].map(([productoId, cantidad]) => {
      const anterior = pedido.detalles.find((detalle) => detalle.productoId === productoId);
      const producto = productos.get(productoId);
      const precio = producto ? producto.precio : anterior.precio;
      const nombre = producto ? producto.nombre : anterior.nombre;
      return { productoId, nombre, cantidad, precio, subtotal: lineSubtotal(precio, cantidad) };
    });

    const actualizado = await this.pedidos.actualizarDetalles(pedido.id, {
      detalles,
      total: sumAmounts(detalles.map((detalle) => detalle.subtotal)),
      estado: ESTADOS_PEDIDO.RECIBIDO,
    }, pedido.version);
    if (!actualizado) throw new NotFoundError(`El pedido ${pedido.id} no existe.`);
    return actualizado;
  }

  /**
   * Desde el segundo parcial el estado del pedido se calcula con sus detalles (cocina y mesero los
   * avanzan). El panel solo puede cancelar, y únicamente si cocina todavía no empezó nada.
   */
  async cambiarEstado(id, body) {
    const pedidoId = parsePositiveId(id, 'id', 'el pedido');
    const estado = parseEstadoPedido(requireBody(body).estado);
    return this.#conReintentos(async () => {
      const pedido = await this.obtener(pedidoId);
      if (estado === pedido.estado) return pedido;
      if (estado !== ESTADOS_PEDIDO.CANCELADO) {
        throw new ConflictError('El estado del pedido avanza solo desde cocina y mesero. Desde el panel solo se puede cancelar.', 'TRANSICION_INVALIDA');
      }
      if (pedido.estado !== ESTADOS_PEDIDO.RECIBIDO || !todosPendientes(pedido.detalles)) {
        throw new ConflictError('Solo se puede cancelar un pedido que la cocina todavía no empezó.', 'TRANSICION_INVALIDA');
      }
      const actualizado = await this.pedidos.actualizarEstado(pedido.id, estado, pedido.version);
      if (!actualizado) throw new NotFoundError(`El pedido ${pedido.id} no existe.`);
      return actualizado;
    });
  }

  /** Repite una operación si chocó con otra solicitud simultánea (control optimista). */
  async #conReintentos(operacion, intentos = 3) {
    for (let intento = 1; ; intento += 1) {
      try {
        return await operacion();
      } catch (error) {
        if (!(error instanceof ConcurrencyError) || intento >= intentos) throw error;
      }
    }
  }

  async #armarDetalles(items) {
    const productos = await this.productoService.obtenerDisponibles(items.map((item) => item.productoId));
    return items.map(({ productoId, cantidad }) => {
      const producto = productos.get(productoId);
      return {
        productoId,
        nombre: producto.nombre,
        cantidad,
        precio: producto.precio,
        subtotal: lineSubtotal(producto.precio, cantidad),
      };
    });
  }
}
