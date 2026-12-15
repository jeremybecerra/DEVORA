import mysql from 'mysql2/promise';
import { ConcurrencyError } from '../../domain/errors.js';
import { ESTADOS_COLA_COCINA, calcularEstadoPedido } from '../../domain/estados.js';
import { ESTADOS_SESION, ORIGEN_ASIGNACION } from '../../domain/sesiones.js';
import { protegerConexion } from './conexion.js';

/**
 * Implementación MySQL del contrato de repositorios.
 * Usa un pool de conexiones, consultas parametrizadas (evitan inyección SQL) y transacciones
 * cuando una operación escribe en más de una tabla.
 *
 * Esquema esperado: docs/esquema-mysql.sql + migración 002 (Adriana) + migración 003 (ajustes del backend).
 * Al arrancar se comprueba que las migraciones estén aplicadas para fallar con un mensaje claro.
 *
 * Fechas: la aplicación envía siempre la hora en UTC (timezone 'Z') en lugar de depender de
 * CURRENT_TIMESTAMP, que usa la zona horaria del servidor MySQL. Así la hora es la misma en
 * cualquier computadora y el frontend la muestra en la hora local del comensal.
 */
export async function crearRepositoriosMysql(dbConfig) {
  const pool = mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
    connectionLimit: dbConfig.connectionLimit,
    waitForConnections: true,
    queueLimit: 100,
    connectTimeout: 5000,
    enableKeepAlive: true,
    decimalNumbers: true,
    timezone: 'Z',
    charset: 'utf8mb4',
  });

  try {
    await pool.query('SELECT 1');
  } catch (error) {
    await pool.end().catch(() => {});
    const wrapped = new Error(`No se pudo conectar a MySQL en ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}: ${error.message}`);
    wrapped.code = 'MYSQL_SIN_CONEXION';
    throw wrapped;
  }
  await verificarMigraciones(pool, dbConfig.database);

  const iso = (fecha) => (fecha ? new Date(fecha).toISOString() : null);

  /** Columna de hora que se registra al llegar a cada estado (lista cerrada: nunca viene del usuario). */
  const COLUMNA_HORA = Object.freeze({
    en_preparacion: 'preparacion_iniciada_en',
    listo: 'listo_en',
    recogido: 'recogido_en',
    entregado: 'entregado_en',
  });

  const aMesa = (fila) => ({ id: String(fila.id), nombre: fila.nombre, estado: fila.estado, capacidad: fila.capacidad });
  const aProducto = (fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    descripcion: fila.descripcion ?? '',
    categoria: fila.categoria ?? '',
    precio: Number(fila.precio),
    disponible: Boolean(fila.disponible),
    imagenUrl: fila.imagen_url ?? '',
    tiempoEstimado: fila.tiempo_estimado ?? null,
  });
  const aComensal = (fila) => ({
    id: fila.id,
    mesaId: String(fila.mesa_id),
    nombre: fila.nombre,
    sesionId: fila.sesion_id === null ? null : Number(fila.sesion_id),
    modalidadPago: fila.modalidad_pago,
    pagoDemoEstado: fila.pago_demo_estado,
    pagoDemoEn: iso(fila.pago_demo_en),
    creadoEn: iso(fila.creado_en),
  });
  const aDetalle = (fila) => ({
    detalleId: fila.id,
    productoId: fila.producto_id,
    nombre: fila.nombre_producto,
    cantidad: fila.cantidad,
    precio: Number(fila.precio_unitario),
    subtotal: Number(fila.subtotal),
    estado: fila.estado_preparacion,
    preparacionIniciadaEn: iso(fila.preparacion_iniciada_en),
    listoEn: iso(fila.listo_en),
    recogidoEn: iso(fila.recogido_en),
    entregadoEn: iso(fila.entregado_en),
    actualizadoEn: iso(fila.actualizado_en),
  });
  const aPedido = (fila, detalles) => ({
    id: fila.id,
    mesaId: String(fila.mesa_id),
    comensalId: fila.comensal_id,
    sesionId: fila.sesion_id === null ? null : Number(fila.sesion_id),
    comensalNombre: fila.comensal_nombre ?? '',
    estado: fila.estado,
    fecha: iso(fila.creado_en),
    actualizadoEn: iso(fila.actualizado_en),
    version: fila.version,
    detalles,
    total: Number(fila.total),
  });
  /** Formato de una línea de la cola de cocina (el que valida panel-restaurante/cocina/js/cola.js). */
  const aLineaCocina = (fila) => ({
    detalleId: fila.id,
    pedidoId: fila.pedido_id,
    mesaId: String(fila.mesa_id),
    comensalId: fila.comensal_id,
    comensalNombre: fila.comensal_nombre ?? '',
    productoId: fila.producto_id,
    nombre: fila.nombre_producto,
    cantidad: fila.cantidad,
    estado: fila.estado_preparacion,
    fecha: iso(fila.pedido_creado_en),
    actualizadoEn: iso(fila.actualizado_en),
    listoEn: iso(fila.listo_en),
  });
  const aSesion = (fila) => ({
    id: Number(fila.id),
    mesaId: String(fila.mesa_id),
    capacidad: fila.capacidad,
    estado: fila.estado,
    creadaEn: iso(fila.creada_en),
    confirmadaCompletaEn: iso(fila.confirmada_completa_en),
    cerradaEn: iso(fila.cerrada_en),
    personas: Number(fila.personas),
    mesero: fila.mesero_id ? { id: fila.mesero_id, nombre: fila.mesero_nombre } : null,
    asignadaEn: iso(fila.asignada_en),
  });
  const aMesero = (fila) => ({
    id: fila.id, nombre: fila.nombre, activo: Boolean(fila.activo), mesasActivas: Number(fila.mesas_activas),
  });
  const aAsignacion = (fila) => ({
    id: Number(fila.id),
    sesionId: Number(fila.sesion_id),
    meseroId: fila.mesero_id,
    origen: fila.origen,
    motivo: fila.motivo,
    estado: fila.estado,
    asignadaEn: iso(fila.asignada_en),
    finalizadaEn: iso(fila.finalizada_en),
    meseroNombre: fila.mesero_nombre ?? '',
  });

  const COLUMNAS_COMENSAL = 'id, mesa_id, nombre, sesion_id, modalidad_pago, pago_demo_estado, pago_demo_en, creado_en';
  const COLUMNAS_DETALLE = `id, pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal,
    estado_preparacion, preparacion_iniciada_en, listo_en, recogido_en, entregado_en, actualizado_en`;

  const SELECT_PEDIDO = `
    SELECT p.id, p.mesa_id, p.comensal_id, p.sesion_id, c.nombre AS comensal_nombre, p.estado, p.total, p.version,
           p.creado_en, p.actualizado_en
    FROM pedidos p
    JOIN comensales c ON c.id = p.comensal_id`;

  const SELECT_LINEA_COCINA = `
    SELECT d.id, d.pedido_id, d.producto_id, d.nombre_producto, d.cantidad, d.estado_preparacion,
           d.actualizado_en, d.listo_en, p.mesa_id, p.comensal_id, p.creado_en AS pedido_creado_en,
           c.nombre AS comensal_nombre
    FROM detalles_pedido d
    JOIN pedidos p ON p.id = d.pedido_id
    JOIN comensales c ON c.id = p.comensal_id`;

  const SELECT_SESION = `
    SELECT s.id, s.mesa_id, s.capacidad, s.estado, s.creada_en, s.confirmada_completa_en, s.cerrada_en,
           (SELECT COUNT(*) FROM comensales c WHERE c.sesion_id = s.id) AS personas,
           a.mesero_id, a.asignada_en, m.nombre AS mesero_nombre
    FROM sesiones_mesa s
    LEFT JOIN asignaciones_mesa a ON a.sesion_id = s.id AND a.estado = 'activa'
    LEFT JOIN meseros m ON m.id = a.mesero_id`;

  const SELECT_MESERO = `
    SELECT m.id, m.nombre, m.activo,
           (SELECT COUNT(*) FROM asignaciones_mesa a WHERE a.mesero_id = m.id AND a.estado = 'activa') AS mesas_activas
    FROM meseros m`;

  /** Ejecuta una función dentro de una transacción; si algo falla, deshace todos los cambios. */
  async function enTransaccion(trabajo) {
    const conexion = await pool.getConnection();
    try {
      await conexion.beginTransaction();
      const resultado = await trabajo(conexion);
      await conexion.commit();
      return resultado;
    } catch (error) {
      await conexion.rollback().catch(() => {});
      throw error;
    } finally {
      conexion.release();
    }
  }

  /**
   * Inserta las líneas nuevas y actualiza las que ya existían (mismo pedido y producto) SIN borrarlas:
   * así cada detalle conserva su id y su estado de cocina. Las nuevas empiezan en "pendiente".
   */
  async function guardarDetalles(conexion, pedidoId, detalles, fecha) {
    const filas = detalles.map((d) => [pedidoId, d.productoId, d.nombre, d.cantidad, d.precio, d.subtotal, fecha]);
    await conexion.query(
      `INSERT INTO detalles_pedido (pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal, actualizado_en)
       VALUES ? AS nuevo
       ON DUPLICATE KEY UPDATE nombre_producto = nuevo.nombre_producto, cantidad = nuevo.cantidad,
         precio_unitario = nuevo.precio_unitario, subtotal = nuevo.subtotal, actualizado_en = nuevo.actualizado_en`,
      [filas],
    );
  }

  /** Si el pedido existe pero no se actualizó, es porque otra solicitud lo cambió antes. */
  async function lanzarSiCambio(ejecutor, id) {
    const [filas] = await ejecutor.execute('SELECT id FROM pedidos WHERE id = ?', [Number(id)]);
    if (filas.length) throw new ConcurrencyError();
  }

  async function detallesDe(ids) {
    if (!ids.length) return new Map();
    const [filas] = await pool.query(`SELECT ${COLUMNAS_DETALLE} FROM detalles_pedido WHERE pedido_id IN (?) ORDER BY id`, [ids]);
    const porPedido = new Map(ids.map((id) => [id, []]));
    for (const fila of filas) porPedido.get(fila.pedido_id)?.push(aDetalle(fila));
    return porPedido;
  }

  const pedidos = {
    async crear({ mesaId, comensalId, sesionId = null, estado, detalles, total, claveIdempotencia = null }) {
      try {
        const id = await enTransaccion(async (conexion) => {
          const ahora = new Date();
          const [resultado] = await conexion.execute(
            `INSERT INTO pedidos (mesa_id, comensal_id, sesion_id, estado, total, clave_idempotencia, creado_en, actualizado_en)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [mesaId, comensalId, sesionId, estado, total, claveIdempotencia, ahora, ahora],
          );
          await guardarDetalles(conexion, resultado.insertId, detalles, ahora);
          return resultado.insertId;
        });
        return pedidos.buscarPorId(id);
      } catch (error) {
        // Dos envíos simultáneos con la misma clave: el segundo devuelve el pedido del primero.
        if (error.code === 'ER_DUP_ENTRY' && claveIdempotencia) {
          // Otra solicitud con la misma clave ganó la carrera: se devuelve su pedido, marcado como ya existente.
          const existente = await pedidos.buscarPorClaveIdempotencia(claveIdempotencia);
          if (existente) Object.defineProperty(existente, 'yaExistia', { value: true });
          return existente;
        }
        throw error;
      }
    },
    async buscarPorId(id) {
      const [filas] = await pool.execute(`${SELECT_PEDIDO} WHERE p.id = ?`, [Number(id)]);
      if (!filas.length) return null;
      const detalles = await detallesDe([filas[0].id]);
      return aPedido(filas[0], detalles.get(filas[0].id));
    },
    async buscarPorClaveIdempotencia(clave) {
      const [filas] = await pool.execute('SELECT id FROM pedidos WHERE clave_idempotencia = ?', [clave]);
      return filas.length ? pedidos.buscarPorId(filas[0].id) : null;
    },
    async listar({ mesaId, estado, sesionId, comensalId } = {}) {
      const condiciones = [];
      const valores = [];
      if (mesaId) { condiciones.push('p.mesa_id = ?'); valores.push(mesaId); }
      if (estado) { condiciones.push('p.estado = ?'); valores.push(estado); }
      if (sesionId) { condiciones.push('p.sesion_id = ?'); valores.push(Number(sesionId)); }
      if (comensalId) { condiciones.push('p.comensal_id = ?'); valores.push(Number(comensalId)); }
      const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
      const [filas] = await pool.execute(`${SELECT_PEDIDO} ${where} ORDER BY p.creado_en DESC, p.id DESC`, valores);
      const detalles = await detallesDe(filas.map((fila) => fila.id));
      return filas.map((fila) => aPedido(fila, detalles.get(fila.id)));
    },
    async actualizarDetalles(id, { detalles, total, estado }, versionEsperada) {
      const actualizado = await enTransaccion(async (conexion) => {
        const ahora = new Date();
        // El UPDATE solo afecta la fila si nadie la cambió desde que se leyó (misma versión).
        const [resultado] = await conexion.execute(
          'UPDATE pedidos SET total = ?, estado = ?, version = version + 1, actualizado_en = ? WHERE id = ? AND version = ?',
          [total, estado, ahora, Number(id), versionEsperada],
        );
        if (!resultado.affectedRows) {
          await lanzarSiCambio(conexion, id);
          return false;
        }
        await guardarDetalles(conexion, Number(id), detalles, ahora);
        return true;
      });
      return actualizado ? pedidos.buscarPorId(id) : null;
    },
    async actualizarEstado(id, estado, versionEsperada) {
      const actualizado = await enTransaccion(async (conexion) => {
        const ahora = new Date();
        const [resultado] = await conexion.execute(
          'UPDATE pedidos SET estado = ?, version = version + 1, actualizado_en = ? WHERE id = ? AND version = ?',
          [estado, ahora, Number(id), versionEsperada],
        );
        if (!resultado.affectedRows) {
          await lanzarSiCambio(conexion, id);
          return false;
        }
        if (estado === 'cancelado') {
          await conexion.execute(
            `UPDATE detalles_pedido SET estado_preparacion = 'cancelado', actualizado_en = ?
             WHERE pedido_id = ? AND estado_preparacion = 'pendiente'`,
            [ahora, Number(id)],
          );
        }
        return true;
      });
      return actualizado ? pedidos.buscarPorId(id) : null;
    },
    async listarDetallesCocina() {
      const [filas] = await pool.query(
        `${SELECT_LINEA_COCINA} WHERE d.estado_preparacion IN (?) ORDER BY p.creado_en, d.id`,
        [ESTADOS_COLA_COCINA],
      );
      return filas.map(aLineaCocina);
    },
    async buscarDetalle(detalleId) {
      const [filas] = await pool.execute(`${SELECT_LINEA_COCINA} WHERE d.id = ?`, [Number(detalleId)]);
      return filas.length ? aLineaCocina(filas[0]) : null;
    },
    /**
     * Cambia el estado de un detalle solo si sigue en estadoEsperado y recalcula el estado del pedido.
     * Se bloquea la fila del pedido (FOR UPDATE) para que dos cambios de platos del mismo pedido
     * no calculen el estado general con datos viejos.
     */
    async actualizarEstadoDetalle(detalleId, estado, estadoEsperado) {
      const columnaHora = COLUMNA_HORA[estado];
      const encontrado = await enTransaccion(async (conexion) => {
        const [detalle] = await conexion.execute('SELECT pedido_id FROM detalles_pedido WHERE id = ?', [Number(detalleId)]);
        if (!detalle.length) return false;
        const pedidoId = detalle[0].pedido_id;
        await conexion.execute('SELECT id FROM pedidos WHERE id = ? FOR UPDATE', [pedidoId]);

        const ahora = new Date();
        const [resultado] = await conexion.execute(
          `UPDATE detalles_pedido SET estado_preparacion = ?, actualizado_en = ?${columnaHora ? `, ${columnaHora} = ?` : ''}
           WHERE id = ? AND estado_preparacion = ?`,
          [estado, ahora, ...(columnaHora ? [ahora] : []), Number(detalleId), estadoEsperado],
        );
        if (!resultado.affectedRows) throw new ConcurrencyError('El plato cambió de estado mientras se actualizaba. Inténtalo de nuevo.');

        const [estados] = await conexion.execute('SELECT estado_preparacion AS estado FROM detalles_pedido WHERE pedido_id = ?', [pedidoId]);
        await conexion.execute(
          'UPDATE pedidos SET estado = ?, version = version + 1, actualizado_en = ? WHERE id = ?',
          [calcularEstadoPedido(estados), ahora, pedidoId],
        );
        return true;
      });
      return encontrado ? pedidos.buscarDetalle(detalleId) : null;
    },
  };

  const sesiones = {
    /** Devuelve la sesión abierta de la mesa o la crea. La clave única de la migración 002 impide dos abiertas. */
    async obtenerOCrearAbierta(mesaId) {
      const abierta = async () => {
        const [filas] = await pool.execute(`${SELECT_SESION} WHERE s.mesa_id = ? AND s.estado <> 'cerrada'`, [mesaId]);
        return filas.length ? aSesion(filas[0]) : null;
      };
      const existente = await abierta();
      if (existente) return existente;
      try {
        await pool.execute(
          `INSERT INTO sesiones_mesa (mesa_id, capacidad, estado, creada_en)
           SELECT id, capacidad, 'formando', ? FROM mesas WHERE id = ?`,
          [new Date(), mesaId],
        );
      } catch (error) {
        // Otro comensal de la misma mesa la creó al mismo tiempo: se usa esa.
        if (error.code !== 'ER_DUP_ENTRY') throw error;
      }
      return abierta();
    },
    async buscarPorId(id) {
      const [filas] = await pool.execute(`${SELECT_SESION} WHERE s.id = ?`, [Number(id)]);
      return filas.length ? aSesion(filas[0]) : null;
    },
    async listarAbiertas() {
      const [filas] = await pool.execute(`${SELECT_SESION} WHERE s.estado <> 'cerrada' ORDER BY s.id`);
      return filas.map(aSesion);
    },
    async listarDeMesero(meseroId) {
      const [filas] = await pool.execute(`${SELECT_SESION} WHERE s.estado <> 'cerrada' AND a.mesero_id = ? ORDER BY s.id`, [Number(meseroId)]);
      return filas.map(aSesion);
    },
    /** formando → completa. Si ya estaba completa o en servicio, no cambia nada. */
    async marcarCompleta(id) {
      await pool.execute(
        "UPDATE sesiones_mesa SET estado = 'completa', confirmada_completa_en = ? WHERE id = ? AND estado = 'formando'",
        [new Date(), Number(id)],
      );
      return sesiones.buscarPorId(id);
    },
    /**
     * Asigna un mesero solo si la sesión no tiene uno activo. Bloquea la sesión y los meseros
     * (FOR UPDATE) para que la elección y el registro ocurran juntos: dos solicitudes simultáneas
     * no pueden asignar dos meseros ni elegir con conteos viejos (R4).
     */
    async asignarAutomaticamente(id, elegir) {
      const existe = await enTransaccion(async (conexion) => {
        const [filas] = await conexion.execute('SELECT id, estado FROM sesiones_mesa WHERE id = ? FOR UPDATE', [Number(id)]);
        if (!filas.length) return false;
        if (filas[0].estado === ESTADOS_SESION.CERRADA) return true;
        const [activa] = await conexion.execute("SELECT id FROM asignaciones_mesa WHERE sesion_id = ? AND estado = 'activa'", [Number(id)]);
        if (activa.length) return true;

        await conexion.execute('SELECT id FROM meseros FOR UPDATE');
        const [meseros] = await conexion.execute(`${SELECT_MESERO} ORDER BY m.id`);
        const meseroId = elegir(meseros.map(aMesero));
        if (meseroId !== null) await abrirAsignacion(conexion, id, { meseroId, origen: ORIGEN_ASIGNACION.AUTOMATICA });
        return true;
      });
      return existe ? sesiones.buscarPorId(id) : null;
    },
    async reasignar(id, { meseroId, motivo }) {
      const existe = await enTransaccion(async (conexion) => {
        const [filas] = await conexion.execute('SELECT id FROM sesiones_mesa WHERE id = ? FOR UPDATE', [Number(id)]);
        if (!filas.length) return false;
        await abrirAsignacion(conexion, id, { meseroId, origen: ORIGEN_ASIGNACION.MANUAL, motivo });
        return true;
      });
      return existe ? sesiones.buscarPorId(id) : null;
    },
    async historial(id) {
      const [filas] = await pool.execute(
        `SELECT a.id, a.sesion_id, a.mesero_id, a.origen, a.motivo, a.estado, a.asignada_en, a.finalizada_en, m.nombre AS mesero_nombre
         FROM asignaciones_mesa a JOIN meseros m ON m.id = a.mesero_id
         WHERE a.sesion_id = ? ORDER BY a.id`,
        [Number(id)],
      );
      return filas.map(aAsignacion);
    },
    async cerrar(id) {
      const existe = await enTransaccion(async (conexion) => {
        const ahora = new Date();
        const [resultado] = await conexion.execute(
          "UPDATE sesiones_mesa SET estado = 'cerrada', cerrada_en = ? WHERE id = ? AND estado <> 'cerrada'",
          [ahora, Number(id)],
        );
        await conexion.execute(
          "UPDATE asignaciones_mesa SET estado = 'finalizada', finalizada_en = ? WHERE sesion_id = ? AND estado = 'activa'",
          [ahora, Number(id)],
        );
        if (resultado.affectedRows) return true;
        const [filas] = await conexion.execute('SELECT id FROM sesiones_mesa WHERE id = ?', [Number(id)]);
        return filas.length > 0;
      });
      return existe ? sesiones.buscarPorId(id) : null;
    },
  };

  /** Cierra la asignación activa (si hay) y abre otra en la misma transacción. */
  async function abrirAsignacion(conexion, sesionId, { meseroId, origen, motivo = null }) {
    const ahora = new Date();
    await conexion.execute(
      "UPDATE asignaciones_mesa SET estado = 'finalizada', finalizada_en = ? WHERE sesion_id = ? AND estado = 'activa'",
      [ahora, Number(sesionId)],
    );
    await conexion.execute(
      `INSERT INTO asignaciones_mesa (sesion_id, mesero_id, estado, origen, motivo, asignada_en)
       VALUES (?, ?, 'activa', ?, ?, ?)`,
      [Number(sesionId), Number(meseroId), origen, motivo, ahora],
    );
    await conexion.execute("UPDATE sesiones_mesa SET estado = 'en_servicio' WHERE id = ?", [Number(sesionId)]);
  }

  return protegerConexion({
    fuente: 'mysql',
    async verificarSalud() {
      await pool.query('SELECT 1');
    },
    mesas: {
      async listar() {
        const [filas] = await pool.execute('SELECT id, nombre, estado, capacidad FROM mesas ORDER BY id');
        return filas.map(aMesa);
      },
      async buscarPorId(id) {
        const [filas] = await pool.execute('SELECT id, nombre, estado, capacidad FROM mesas WHERE id = ?', [String(id)]);
        return filas.length ? aMesa(filas[0]) : null;
      },
    },
    productos: {
      async listar() {
        const [filas] = await pool.execute(
          'SELECT id, nombre, descripcion, categoria, precio, disponible, imagen_url, tiempo_estimado FROM productos ORDER BY categoria, nombre',
        );
        return filas.map(aProducto);
      },
      async buscarPorIds(ids) {
        if (!ids.length) return [];
        const [filas] = await pool.query(
          'SELECT id, nombre, descripcion, categoria, precio, disponible, imagen_url, tiempo_estimado FROM productos WHERE id IN (?)',
          [ids.map(Number)],
        );
        return filas.map(aProducto);
      },
    },
    comensales: {
      async crear({ mesaId, nombre, sesionId = null }) {
        const [resultado] = await pool.execute(
          'INSERT INTO comensales (mesa_id, nombre, sesion_id, creado_en) VALUES (?, ?, ?, ?)',
          [mesaId, nombre, sesionId, new Date()],
        );
        return this.buscarPorId(resultado.insertId);
      },
      async buscarPorId(id) {
        const [filas] = await pool.execute(`SELECT ${COLUMNAS_COMENSAL} FROM comensales WHERE id = ?`, [Number(id)]);
        return filas.length ? aComensal(filas[0]) : null;
      },
      async listarPorSesion(sesionId) {
        const [filas] = await pool.execute(`SELECT ${COLUMNAS_COMENSAL} FROM comensales WHERE sesion_id = ? ORDER BY id`, [Number(sesionId)]);
        return filas.map(aComensal);
      },
      /** Modalidad de pago declarada y registro del pago simulado (nunca un cobro real). */
      async actualizarPago(id, { modalidadPago, pagoDemoEstado }) {
        const cambios = [];
        const valores = [];
        if (modalidadPago !== undefined) { cambios.push('modalidad_pago = ?'); valores.push(modalidadPago); }
        if (pagoDemoEstado !== undefined) {
          cambios.push('pago_demo_estado = ?', 'pago_demo_en = ?');
          valores.push(pagoDemoEstado, pagoDemoEstado === 'registrado_demo' ? new Date() : null);
        }
        if (cambios.length) await pool.execute(`UPDATE comensales SET ${cambios.join(', ')} WHERE id = ?`, [...valores, Number(id)]);
        return this.buscarPorId(id);
      },
    },
    pedidos,
    meseros: {
      async listar() {
        const [filas] = await pool.execute(`${SELECT_MESERO} ORDER BY m.id`);
        return filas.map(aMesero);
      },
      async buscarPorId(id) {
        const [filas] = await pool.execute(`${SELECT_MESERO} WHERE m.id = ?`, [Number(id)]);
        return filas.length ? aMesero(filas[0]) : null;
      },
    },
    usuarios: {
      /** Cuenta del personal: activa solo si la cuenta y (si es mesero) el mesero están activos. */
      async buscarPorUsuario(usuario) {
        const [filas] = await pool.execute(
          `SELECT u.id, u.usuario, u.clave_hash, u.rol, u.nombre, u.mesero_id, u.activo,
                  m.nombre AS mesero_nombre, m.activo AS mesero_activo
           FROM usuarios_personal u LEFT JOIN meseros m ON m.id = u.mesero_id
           WHERE u.usuario = ?`,
          [usuario],
        );
        if (!filas.length) return null;
        const fila = filas[0];
        return {
          id: fila.id,
          usuario: fila.usuario,
          rol: fila.rol,
          nombre: fila.mesero_nombre ?? fila.nombre,
          meseroId: fila.mesero_id ?? null,
          activo: Boolean(fila.activo) && (fila.mesero_id ? Boolean(fila.mesero_activo) : true),
          claveHash: fila.clave_hash,
        };
      },
    },
    sesiones,
    async cerrar() {
      await pool.end();
    },
  });
}

/**
 * Comprueba al arrancar que la base tenga las migraciones 002 y 003. Sin ellas el backend
 * fallaría a mitad de una solicitud; así falla de inmediato con un mensaje que dice qué falta.
 */
async function verificarMigraciones(pool, baseDatos) {
  const requeridas = [
    ['mesas', 'capacidad', '002'], ['sesiones_mesa', 'id', '002'], ['asignaciones_mesa', 'id', '002'],
    ['detalles_pedido', 'estado_preparacion', '002'], ['comensales', 'modalidad_pago', '002'],
    ['asignaciones_mesa', 'origen', '003'], ['usuarios_personal', 'clave_hash', '003'], ['detalles_pedido', 'actualizado_en', '003'],
  ];
  const [filas] = await pool.execute(
    'SELECT TABLE_NAME AS tabla, COLUMN_NAME AS columna FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()',
  );
  const existentes = new Set(filas.map((f) => `${f.tabla}.${f.columna}`));
  const faltantes = requeridas.filter(([tabla, columna]) => !existentes.has(`${tabla}.${columna}`));
  if (faltantes.length) {
    await pool.end().catch(() => {});
    const migraciones = [...new Set(faltantes.map(([, , migracion]) => migracion))].join(' y ');
    const error = new Error(
      `La base "${baseDatos}" no tiene las migraciones ${migraciones} (faltan: ${faltantes.map(([t, c]) => `${t}.${c}`).join(', ')}). `
      + 'Aplica docs/migraciones/ en orden sobre una base de prueba (por ejemplo devora_piloto).',
    );
    error.code = 'MYSQL_SIN_MIGRACION';
    throw error;
  }
}
