import { ConcurrencyError } from '../../domain/errors.js';
import { hashClave } from '../../domain/seguridad.js';
import {
  CAMPO_HORA_ESTADO, ESTADOS_COLA_COCINA, ESTADOS_DETALLE, calcularEstadoPedido,
} from '../../domain/estados.js';
import { CAPACIDAD_POR_DEFECTO, ESTADOS_SESION, ORIGEN_ASIGNACION } from '../../domain/sesiones.js';
import { DATOS_INICIALES } from './datos-iniciales.js';

/**
 * Implementación en memoria del contrato de repositorios.
 * Sirve para desarrollar y para las pruebas automáticas: arranca sin instalar nada y se reinicia
 * con cada ejecución. Devuelve copias de los objetos para que nadie modifique los datos por fuera.
 */
export function crearRepositoriosMemoria(datos = DATOS_INICIALES) {
  const copia = (valor) => (valor === null || valor === undefined ? null : structuredClone(valor));
  const ahora = () => new Date().toISOString();

  const mesas = new Map(datos.mesas.map((mesa) => [mesa.id, { ...mesa }]));
  const productos = new Map(datos.productos.map((producto) => [producto.id, { ...producto }]));
  const comensales = new Map();
  const pedidos = new Map();
  const clavesIdempotencia = new Map();
  let siguienteComensal = 1;
  let siguientePedido = 1;
  let siguienteDetalle = 1;
  const meseros = new Map((datos.meseros ?? []).map((mesero) => [mesero.id, { ...mesero }]));
  const sesiones = new Map();
  const hashes = new Map();
  const asignaciones = [];
  let siguienteSesion = 1;
  let siguienteAsignacion = 1;

  const asignacionActiva = (sesionId) => asignaciones.find((a) => a.sesionId === sesionId && a.estado === 'activa');
  const mesasActivasDe = (meseroId) => asignaciones.filter((a) => a.meseroId === meseroId && a.estado === 'activa').length;
  const personasEn = (sesionId) => [...comensales.values()].filter((c) => c.sesionId === sesionId).length;

  /** Vista pública de una sesión, con su mesero activo y cuántas personas tiene. */
  const aSesion = (sesion) => {
    const activa = asignacionActiva(sesion.id);
    const mesero = activa ? meseros.get(activa.meseroId) : null;
    return {
      ...structuredClone(sesion),
      personas: personasEn(sesion.id),
      mesero: mesero ? { id: mesero.id, nombre: mesero.nombre } : null,
      asignadaEn: activa?.asignadaEn ?? null,
    };
  };

  /** Cierra la asignación activa (si hay) y abre otra; en memoria no hay await en medio: es atómico. */
  const abrirAsignacion = (sesion, { meseroId, origen, motivo = null }) => {
    const fecha = ahora();
    const anterior = asignacionActiva(sesion.id);
    if (anterior) Object.assign(anterior, { estado: 'finalizada', finalizadaEn: fecha });
    asignaciones.push({
      id: siguienteAsignacion++, sesionId: sesion.id, meseroId, origen, motivo,
      estado: 'activa', asignadaEn: fecha, finalizadaEn: null,
    });
    sesion.estado = ESTADOS_SESION.EN_SERVICIO;
  };

  /** Detalle nuevo: recibe su id estable y empieza pendiente (ya visible para cocina). */
  const nuevoDetalle = (detalle, fecha) => ({
    ...structuredClone(detalle),
    detalleId: siguienteDetalle++,
    estado: ESTADOS_DETALLE.PENDIENTE,
    preparacionIniciadaEn: null,
    listoEn: null,
    recogidoEn: null,
    entregadoEn: null,
    actualizadoEn: fecha,
  });

  /** Ubica un detalle por su id en todos los pedidos. */
  const ubicarDetalle = (detalleId) => {
    for (const pedido of pedidos.values()) {
      const detalle = pedido.detalles.find((d) => d.detalleId === Number(detalleId));
      if (detalle) return { pedido, detalle };
    }
    return null;
  };

  /** Formato de una línea de la cola de cocina (el que valida panel-restaurante/cocina/js/cola.js). */
  const aLineaCocina = (pedido, detalle) => ({
    detalleId: detalle.detalleId,
    pedidoId: pedido.id,
    mesaId: pedido.mesaId,
    comensalId: pedido.comensalId,
    comensalNombre: comensales.get(pedido.comensalId)?.nombre ?? '',
    productoId: detalle.productoId,
    nombre: detalle.nombre,
    cantidad: detalle.cantidad,
    estado: detalle.estado,
    fecha: pedido.fecha,
    actualizadoEn: detalle.actualizadoEn,
    listoEn: detalle.listoEn,
  });

  const conNombreComensal = (pedido) => ({
    ...pedido,
    comensalNombre: comensales.get(pedido.comensalId)?.nombre ?? '',
  });

  const repositorioPedidos = {
    async crear({ mesaId, comensalId, sesionId = null, estado, detalles, total, claveIdempotencia = null }) {
      const fecha = ahora();
      const pedido = {
        id: siguientePedido++, mesaId, comensalId, sesionId, estado, fecha, actualizadoEn: fecha, version: 1,
        detalles: detalles.map((detalle) => nuevoDetalle(detalle, fecha)), total,
      };
      pedidos.set(pedido.id, pedido);
      if (claveIdempotencia) clavesIdempotencia.set(claveIdempotencia, pedido.id);
      return copia(conNombreComensal(pedido));
    },
    async buscarPorId(id) {
      const pedido = pedidos.get(Number(id));
      return pedido ? copia(conNombreComensal(pedido)) : null;
    },
    async buscarPorClaveIdempotencia(clave) {
      const id = clavesIdempotencia.get(clave);
      return id ? repositorioPedidos.buscarPorId(id) : null;
    },
    async listar({ mesaId, estado, sesionId, comensalId } = {}) {
      return [...pedidos.values()]
        .filter((pedido) => (!mesaId || pedido.mesaId === mesaId) && (!estado || pedido.estado === estado)
          && (!sesionId || pedido.sesionId === sesionId) && (!comensalId || pedido.comensalId === comensalId))
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id)
        .map((pedido) => copia(conNombreComensal(pedido)));
    },
    async actualizarDetalles(id, { detalles, total, estado }, versionEsperada) {
      const pedido = pedidos.get(Number(id));
      if (!pedido) return null;
      if (pedido.version !== versionEsperada) throw new ConcurrencyError();
      // Las líneas que ya existían conservan su id y su estado; solo las nuevas reciben id.
      const fecha = ahora();
      const nuevos = detalles.map((detalle) => {
        const anterior = pedido.detalles.find((d) => d.productoId === detalle.productoId);
        return anterior
          ? { ...anterior, ...structuredClone(detalle), detalleId: anterior.detalleId, estado: anterior.estado, actualizadoEn: fecha }
          : nuevoDetalle(detalle, fecha);
      });
      Object.assign(pedido, { detalles: nuevos, total, estado, actualizadoEn: fecha, version: pedido.version + 1 });
      return copia(conNombreComensal(pedido));
    },
    async actualizarEstado(id, estado, versionEsperada) {
      const pedido = pedidos.get(Number(id));
      if (!pedido) return null;
      if (pedido.version !== versionEsperada) throw new ConcurrencyError();
      const fecha = ahora();
      if (estado === 'cancelado') {
        for (const detalle of pedido.detalles) {
          if (detalle.estado === ESTADOS_DETALLE.PENDIENTE) Object.assign(detalle, { estado: ESTADOS_DETALLE.CANCELADO, actualizadoEn: fecha });
        }
      }
      Object.assign(pedido, { estado, actualizadoEn: fecha, version: pedido.version + 1 });
      return copia(conNombreComensal(pedido));
    },
    async listarDetallesCocina() {
      const lineas = [];
      for (const pedido of pedidos.values()) {
        for (const detalle of pedido.detalles) {
          if (ESTADOS_COLA_COCINA.includes(detalle.estado)) lineas.push(aLineaCocina(pedido, detalle));
        }
      }
      return lineas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.detalleId - b.detalleId);
    },
    async buscarDetalle(detalleId) {
      const encontrado = ubicarDetalle(detalleId);
      return encontrado ? aLineaCocina(encontrado.pedido, encontrado.detalle) : null;
    },
    /**
     * Cambia el estado de un detalle solo si sigue en estadoEsperado (control optimista, como version
     * en los pedidos) y recalcula el estado general del pedido en la misma operación.
     */
    async actualizarEstadoDetalle(detalleId, estado, estadoEsperado) {
      const encontrado = ubicarDetalle(detalleId);
      if (!encontrado) return null;
      const { pedido, detalle } = encontrado;
      if (detalle.estado !== estadoEsperado) throw new ConcurrencyError('El plato cambió de estado mientras se actualizaba. Inténtalo de nuevo.');
      const fecha = ahora();
      detalle.estado = estado;
      detalle.actualizadoEn = fecha;
      const campoHora = CAMPO_HORA_ESTADO[estado];
      if (campoHora) detalle[campoHora] = fecha;
      Object.assign(pedido, { estado: calcularEstadoPedido(pedido.detalles), actualizadoEn: fecha, version: pedido.version + 1 });
      return aLineaCocina(pedido, detalle);
    },
  };

  return {
    fuente: 'memory',
    async verificarSalud() {},
    mesas: {
      async listar() {
        return [...mesas.values()].sort((a, b) => a.id.localeCompare(b.id)).map(copia);
      },
      async buscarPorId(id) {
        return copia(mesas.get(String(id)));
      },
    },
    productos: {
      async listar() {
        return [...productos.values()].map(copia);
      },
      async buscarPorIds(ids) {
        return ids.map((id) => productos.get(Number(id))).filter(Boolean).map(copia);
      },
    },
    comensales: {
      async crear({ mesaId, nombre, sesionId = null }) {
        const comensal = {
          id: siguienteComensal++, mesaId, nombre, sesionId,
          modalidadPago: 'sin_definir', pagoDemoEstado: 'pendiente', creadoEn: ahora(),
        };
        comensales.set(comensal.id, comensal);
        return copia(comensal);
      },
      async buscarPorId(id) {
        return copia(comensales.get(Number(id)));
      },
      async listarPorSesion(sesionId) {
        return [...comensales.values()].filter((c) => c.sesionId === Number(sesionId)).sort((a, b) => a.id - b.id).map(copia);
      },
      /** Modalidad de pago declarada y registro del pago simulado (nunca un cobro real). */
      async actualizarPago(id, { modalidadPago, pagoDemoEstado }) {
        const comensal = comensales.get(Number(id));
        if (!comensal) return null;
        if (modalidadPago !== undefined) comensal.modalidadPago = modalidadPago;
        if (pagoDemoEstado !== undefined) {
          comensal.pagoDemoEstado = pagoDemoEstado;
          comensal.pagoDemoEn = pagoDemoEstado === 'registrado_demo' ? ahora() : null;
        }
        return copia(comensal);
      },
    },
    pedidos: repositorioPedidos,
    usuarios: {
      /** Cuenta del personal (activo = la cuenta y, si es mesero, el mesero). La clave se guarda como hash. */
      async buscarPorUsuario(usuario) {
        const cuenta = (datos.usuarios ?? []).find((u) => u.usuario === usuario);
        if (!cuenta) return null;
        // El hash se calcula la primera vez que se usa la cuenta (scrypt es lento a propósito).
        if (!hashes.has(cuenta.id)) hashes.set(cuenta.id, cuenta.claveHash ?? hashClave(cuenta.clave));
        const mesero = cuenta.meseroId ? meseros.get(cuenta.meseroId) : null;
        return {
          id: cuenta.id, usuario: cuenta.usuario, rol: cuenta.rol, nombre: mesero?.nombre ?? cuenta.nombre,
          meseroId: cuenta.meseroId ?? null, activo: cuenta.activo !== false && (mesero ? mesero.activo : true),
          claveHash: hashes.get(cuenta.id),
        };
      },
    },
    meseros: {
      async listar() {
        return [...meseros.values()].sort((a, b) => a.id - b.id)
          .map((mesero) => ({ ...mesero, mesasActivas: mesasActivasDe(mesero.id) }));
      },
      async buscarPorId(id) {
        const mesero = meseros.get(Number(id));
        return mesero ? { ...mesero, mesasActivas: mesasActivasDe(mesero.id) } : null;
      },
    },
    sesiones: {
      /** Devuelve la sesión abierta de la mesa o la crea (nunca dos abiertas para la misma mesa). */
      async obtenerOCrearAbierta(mesaId) {
        const abierta = [...sesiones.values()].find((s) => s.mesaId === mesaId && s.estado !== ESTADOS_SESION.CERRADA);
        if (abierta) return aSesion(abierta);
        const sesion = {
          id: siguienteSesion++, mesaId, capacidad: mesas.get(mesaId)?.capacidad ?? CAPACIDAD_POR_DEFECTO,
          estado: ESTADOS_SESION.FORMANDO, creadaEn: ahora(), confirmadaCompletaEn: null, cerradaEn: null,
        };
        sesiones.set(sesion.id, sesion);
        return aSesion(sesion);
      },
      async buscarPorId(id) {
        const sesion = sesiones.get(Number(id));
        return sesion ? aSesion(sesion) : null;
      },
      /** Sesiones abiertas con asignación activa de este mesero. */
      async listarDeMesero(meseroId) {
        return [...sesiones.values()]
          .filter((s) => s.estado !== ESTADOS_SESION.CERRADA && asignacionActiva(s.id)?.meseroId === Number(meseroId))
          .map(aSesion);
      },
      async listarAbiertas() {
        return [...sesiones.values()].filter((s) => s.estado !== ESTADOS_SESION.CERRADA).map(aSesion);
      },
      /** formando → completa. Si ya estaba completa o en servicio, no cambia nada. */
      async marcarCompleta(id) {
        const sesion = sesiones.get(Number(id));
        if (!sesion) return null;
        if (sesion.estado === ESTADOS_SESION.FORMANDO) {
          Object.assign(sesion, { estado: ESTADOS_SESION.COMPLETA, confirmadaCompletaEn: ahora() });
        }
        return aSesion(sesion);
      },
      /**
       * Asigna un mesero solo si la sesión todavía no tiene uno activo. La elección y el registro
       * ocurren juntos, así dos solicitudes simultáneas no pueden asignar dos meseros (R4).
       */
      async asignarAutomaticamente(id, elegir) {
        const sesion = sesiones.get(Number(id));
        if (!sesion) return null;
        if (sesion.estado !== ESTADOS_SESION.CERRADA && !asignacionActiva(sesion.id)) {
          const lista = [...meseros.values()].map((m) => ({ ...m, mesasActivas: mesasActivasDe(m.id) }));
          const meseroId = elegir(lista);
          if (meseroId !== null) abrirAsignacion(sesion, { meseroId, origen: ORIGEN_ASIGNACION.AUTOMATICA });
        }
        return aSesion(sesion);
      },
      async reasignar(id, { meseroId, motivo }) {
        const sesion = sesiones.get(Number(id));
        if (!sesion) return null;
        abrirAsignacion(sesion, { meseroId, origen: ORIGEN_ASIGNACION.MANUAL, motivo });
        return aSesion(sesion);
      },
      async historial(id) {
        return asignaciones.filter((a) => a.sesionId === Number(id))
          .map((a) => ({ ...a, meseroNombre: meseros.get(a.meseroId)?.nombre ?? '' }));
      },
      async cerrar(id) {
        const sesion = sesiones.get(Number(id));
        if (!sesion) return null;
        const fecha = ahora();
        const activa = asignacionActiva(sesion.id);
        if (activa) Object.assign(activa, { estado: 'finalizada', finalizadaEn: fecha });
        Object.assign(sesion, { estado: ESTADOS_SESION.CERRADA, cerradaEn: fecha });
        return aSesion(sesion);
      },
    },
    async cerrar() {},
  };
}
