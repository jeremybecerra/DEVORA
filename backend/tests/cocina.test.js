import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { calcularEstadoPedido } from '../src/domain/estados.js';
import { levantarApi, registrarComensal } from './helpers.js';

let api;
let cerrar;

beforeEach(async () => { ({ api, cerrar } = await levantarApi()); });
afterEach(async () => { await cerrar(); });

async function crearPedido(mesaId = '05', nombre = 'Pame', items = [{ productoId: 1, cantidad: 2 }, { productoId: 5, cantidad: 1 }]) {
  const comensalId = await registrarComensal(api, mesaId, nombre);
  const { body } = await api('POST', '/api/pedidos', { mesaId, comensalId, items });
  return body;
}

const marcar = (detalleId, estado) => api('PATCH', `/api/cocina/detalles/${detalleId}/estado`, { estado });

describe('Estado del pedido calculado desde sus detalles', () => {
  const d = (...estados) => estados.map((estado) => ({ estado }));
  it('aplica las reglas de la sección 3 del contrato', () => {
    assert.equal(calcularEstadoPedido(d('pendiente', 'pendiente')), 'recibido');
    assert.equal(calcularEstadoPedido(d('pendiente', 'listo')), 'en_preparacion');
    assert.equal(calcularEstadoPedido(d('listo', 'recogido')), 'listo');
    assert.equal(calcularEstadoPedido(d('entregado', 'cancelado')), 'entregado');
    assert.equal(calcularEstadoPedido(d('cancelado')), 'cancelado');
    assert.equal(calcularEstadoPedido([{}]), 'recibido');
  });
});

describe('Cola de cocina', () => {
  it('el pedido confirmado aparece en la cola sin pasos del mesero (R1)', async () => {
    const pedido = await crearPedido();
    const { status, body } = await api('GET', '/api/cocina/cola');
    assert.equal(status, 200);
    assert.equal(body.length, 2);
    const linea = body[0];
    for (const campo of ['detalleId', 'pedidoId', 'mesaId', 'productoId', 'nombre', 'cantidad', 'estado', 'fecha', 'comensalNombre']) {
      assert.ok(campo in linea, campo);
    }
    assert.equal(linea.pedidoId, pedido.id);
    assert.equal(linea.mesaId, '05');
    assert.equal(linea.estado, 'pendiente');
    assert.ok(Number.isFinite(Date.parse(linea.fecha)));
    assert.ok(!('precio' in linea) && !('subtotal' in linea), 'cocina no ve importes');
  });

  it('ordena por llegada y no repite detalles', async () => {
    const primero = await crearPedido('05', 'Pame');
    const segundo = await crearPedido('06', 'Luis', [{ productoId: 1, cantidad: 1 }]);
    const { body } = await api('GET', '/api/cocina/cola');
    assert.deepEqual(body.map((l) => l.pedidoId), [primero.id, primero.id, segundo.id]);
    assert.equal(new Set(body.map((l) => l.detalleId)).size, body.length);
  });

  it('cada pedido trae detalleId y estado por línea', async () => {
    const pedido = await crearPedido();
    for (const detalle of pedido.detalles) {
      assert.ok(Number.isInteger(detalle.detalleId));
      assert.equal(detalle.estado, 'pendiente');
    }
  });
});

describe('Cambio de estado desde cocina', () => {
  it('avanza pendiente → en_preparacion → listo y recalcula el pedido', async () => {
    const pedido = await crearPedido();
    const [silpancho, limonada] = pedido.detalles;

    const r1 = await marcar(silpancho.detalleId, 'en_preparacion');
    assert.equal(r1.status, 200);
    assert.equal(r1.body.estado, 'en_preparacion');
    assert.equal((await api('GET', `/api/pedidos/${pedido.id}`)).body.estado, 'en_preparacion');

    await marcar(silpancho.detalleId, 'listo');
    assert.equal((await api('GET', `/api/pedidos/${pedido.id}`)).body.estado, 'en_preparacion');
    await marcar(limonada.detalleId, 'en_preparacion');
    const r2 = await marcar(limonada.detalleId, 'listo');
    assert.ok(r2.body.listoEn);
    const final = (await api('GET', `/api/pedidos/${pedido.id}`)).body;
    assert.equal(final.estado, 'listo');
    assert.equal(final.total, pedido.total, 'cocina no cambia importes');
  });

  it('es idempotente: repetir el mismo estado no da error', async () => {
    const { detalles: [detalle] } = await crearPedido();
    await marcar(detalle.detalleId, 'en_preparacion');
    const repetido = await marcar(detalle.detalleId, 'en_preparacion');
    assert.equal(repetido.status, 200);
    assert.equal(repetido.body.estado, 'en_preparacion');
  });

  it('dos toques simultáneos dejan un solo cambio', async () => {
    const { id, detalles: [detalle] } = await crearPedido();
    const respuestas = await Promise.all([marcar(detalle.detalleId, 'en_preparacion'), marcar(detalle.detalleId, 'en_preparacion')]);
    assert.deepEqual(respuestas.map((r) => r.status), [200, 200]);
    const pedido = (await api('GET', `/api/pedidos/${id}`)).body;
    assert.equal(pedido.version, 2);
  });

  it('rechaza saltos y retrocesos con 409 TRANSICION_INVALIDA', async () => {
    const { detalles: [detalle] } = await crearPedido();
    const salto = await marcar(detalle.detalleId, 'listo');
    assert.equal(salto.status, 409);
    assert.equal(salto.body.codigo, 'TRANSICION_INVALIDA');
    await marcar(detalle.detalleId, 'en_preparacion');
    await marcar(detalle.detalleId, 'listo');
    const atras = await marcar(detalle.detalleId, 'en_preparacion');
    assert.equal(atras.status, 409);
  });

  it('cocina no puede marcar recogido, entregado ni cancelado', async () => {
    const { detalles: [detalle] } = await crearPedido();
    for (const estado of ['recogido', 'entregado', 'cancelado', 'pendiente', undefined]) {
      const { status, body } = await marcar(detalle.detalleId, estado);
      assert.equal(status, 400, String(estado));
      assert.equal(body.codigo, 'DATOS_INVALIDOS');
    }
  });

  it('un detalle inexistente responde 404 y un id inválido 400', async () => {
    assert.equal((await marcar(999, 'en_preparacion')).status, 404);
    assert.equal((await marcar('abc', 'en_preparacion')).status, 400);
  });
});
