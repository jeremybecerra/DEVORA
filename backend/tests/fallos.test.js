import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { levantarApi } from './helpers.js';

/**
 * Cancelación y fallos de red (distribución, Pamela B: "validar estado de pedido y detalle ante
 * cancelación, fallo de red y reinicio"; CA-05, CA-10 y CA-18). El reinicio (CA-06) se prueba con
 * MySQL real: en memoria los datos se pierden al reiniciar por diseño.
 */
let api;
let cerrar;
beforeEach(async () => {
  ({ api, cerrar } = await levantarApi({ env: { AUTH_REQUERIDA: 'true', AUTH_SECRETO: 'f'.repeat(40) } }));
});
afterEach(async () => { await cerrar(); });

const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const login = async (usuario, clave) => bearer((await api('POST', '/api/auth/login', { usuario, clave })).body.token);
async function comensal(nombre = 'Pame', mesaId = '05') {
  const { body } = await api('POST', '/api/comensales', { mesaId, nombre });
  return { ...body, auth: bearer(body.token) };
}
async function mesaLlena() {
  const pame = await comensal('Pame');
  for (const nombre of ['Luis', 'Ana', 'Leo']) await comensal(nombre);
  return pame;
}
const pedir = (c, items, extra = {}) => api('POST', '/api/pedidos', { mesaId: c.mesaId, comensalId: c.id, items }, { ...c.auth, ...extra });

describe('Cancelación: pedido y detalles quedan coherentes', () => {
  it('cancelar un pedido pendiente cancela todos sus platos, lo saca de cocina y de la cuenta', async () => {
    const pame = await mesaLlena();
    const admin = await login('admin', 'demo-admin');
    const cocina = await login('cocina', 'demo-cocina');
    const { body: pedido } = await pedir(pame, [{ productoId: 1, cantidad: 2 }, { productoId: 5, cantidad: 1 }]);
    const { body: segundo } = await pedir(pame, [{ productoId: 3, cantidad: 1 }]);
    assert.equal((await api('GET', '/api/cocina/cola', undefined, cocina)).body.length, 3); // la cola es por plato

    const cancelado = await api('PATCH', `/api/pedidos/${pedido.id}/estado`, { estado: 'cancelado' }, admin);
    assert.equal(cancelado.status, 200);
    assert.equal(cancelado.body.estado, 'cancelado');
    assert.deepEqual(cancelado.body.detalles.map((d) => d.estado), ['cancelado', 'cancelado']);

    // Cocina solo ve el plato del pedido que sigue vivo.
    const cola = (await api('GET', '/api/cocina/cola', undefined, cocina)).body;
    assert.deepEqual(cola.map((d) => d.pedidoId), [segundo.id]);
    // La cuenta del comensal no cobra lo cancelado: solo la sopa (22).
    const cuenta = (await api('GET', `/api/comensales/${pame.id}/cuenta`, undefined, pame.auth)).body;
    assert.equal(cuenta.total, 22);
    // Un pedido cancelado ya no admite productos ni avances de cocina.
    assert.equal((await api('POST', `/api/pedidos/${pedido.id}/items`, { items: [{ productoId: 7, cantidad: 1 }] }, pame.auth)).status, 409);
    const detalle = pedido.detalles[0].detalleId;
    const avance = await api('PATCH', `/api/cocina/detalles/${detalle}/estado`, { estado: 'en_preparacion' }, cocina);
    assert.equal(avance.status, 409);
    assert.equal(avance.body.codigo, 'TRANSICION_INVALIDA');
  });

  it('cancelar dos veces (reintento) responde lo mismo y no cambia nada', async () => {
    const pame = await comensal();
    const admin = await login('admin', 'demo-admin');
    const { body: pedido } = await pedir(pame, [{ productoId: 1, cantidad: 1 }]);
    const primera = await api('PATCH', `/api/pedidos/${pedido.id}/estado`, { estado: 'cancelado' }, admin);
    const segunda = await api('PATCH', `/api/pedidos/${pedido.id}/estado`, { estado: 'cancelado' }, admin);
    assert.equal(segunda.status, 200);
    assert.deepEqual(segunda.body, primera.body);
  });

  it('CA-05: si cocina ya empezó, cancelar se rechaza y el pedido queda exactamente igual', async () => {
    const pame = await comensal();
    const admin = await login('admin', 'demo-admin');
    const cocina = await login('cocina', 'demo-cocina');
    const { body: pedido } = await pedir(pame, [{ productoId: 1, cantidad: 1 }, { productoId: 5, cantidad: 1 }]);
    await api('PATCH', `/api/cocina/detalles/${pedido.detalles[0].detalleId}/estado`, { estado: 'en_preparacion' }, cocina);
    const antes = (await api('GET', `/api/pedidos/${pedido.id}`, undefined, admin)).body;

    const rechazo = await api('PATCH', `/api/pedidos/${pedido.id}/estado`, { estado: 'cancelado' }, admin);
    assert.equal(rechazo.status, 409);
    assert.deepEqual((await api('GET', `/api/pedidos/${pedido.id}`, undefined, admin)).body, antes);
  });

  it('el comensal no puede cancelar su pedido por la API del panel (solo admin)', async () => {
    const pame = await comensal();
    const { body: pedido } = await pedir(pame, [{ productoId: 1, cantidad: 1 }]);
    assert.equal((await api('PATCH', `/api/pedidos/${pedido.id}/estado`, { estado: 'cancelado' }, pame.auth)).status, 403);
  });
});

describe('Simultaneidad en la asignación (CA-12)', () => {
  it('8 personas escanean el QR a la vez: una sola sesión y un solo mesero asignado', async () => {
    const admin = await login('admin', 'demo-admin');
    const registros = await Promise.all(Array.from({ length: 8 }, (_, i) => comensal(`Persona ${i + 1}`, '06')));
    assert.ok(registros.every((r) => r.id));
    assert.equal(new Set(registros.map((r) => r.sesionId)).size, 1);
    const sesionId = registros[0].sesionId;
    const historial = (await api('GET', `/api/sesiones/${sesionId}/asignaciones`, undefined, admin)).body;
    assert.equal(historial.filter((h) => h.estado === 'activa').length, 1);
    assert.equal(historial.length, 1);
    const meseros = (await api('GET', '/api/admin/meseros', undefined, admin)).body;
    assert.equal(meseros.reduce((suma, m) => suma + m.mesasActivas, 0), 1);
  });
});

describe('Fallo de red: los reintentos no duplican nada (CA-10, CA-18)', () => {
  it('el celular reenvía el pedido tras un corte: con la misma clave hay un solo pedido y una línea en cocina', async () => {
    const pame = await comensal();
    const cocina = await login('cocina', 'demo-cocina');
    const clave = { 'Idempotency-Key': 'pedido-pame-1' };
    // Dos envíos simultáneos (doble toque) y uno más tarde (reintento tras el corte).
    const [a, b] = await Promise.all([pedir(pame, [{ productoId: 1, cantidad: 1 }], clave), pedir(pame, [{ productoId: 1, cantidad: 1 }], clave)]);
    const c = await pedir(pame, [{ productoId: 1, cantidad: 1 }], clave);
    assert.deepEqual(new Set([a.body.id, b.body.id, c.body.id]).size, 1);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(c.status, 200);
    assert.equal((await api('GET', '/api/cocina/cola', undefined, cocina)).body.length, 1);
  });

  it('agregar productos con la misma clave suma una sola vez, aunque llegue repetido a la vez', async () => {
    const pame = await comensal();
    const { body: pedido } = await pedir(pame, [{ productoId: 1, cantidad: 1 }]);
    const agregar = () => api('POST', `/api/pedidos/${pedido.id}/items`, { items: [{ productoId: 1, cantidad: 2 }] }, { ...pame.auth, 'Idempotency-Key': 'agregar-1' });
    const [a, b] = await Promise.all([agregar(), agregar()]);
    const c = await agregar();
    for (const r of [a, b, c]) assert.equal(r.status, 200);
    const final = (await api('GET', `/api/pedidos/${pedido.id}`, undefined, pame.auth)).body;
    assert.equal(final.detalles[0].cantidad, 3);
    assert.equal(final.total, 105);
    // Una clave nueva sí es un agregado nuevo.
    await api('POST', `/api/pedidos/${pedido.id}/items`, { items: [{ productoId: 1, cantidad: 1 }] }, { ...pame.auth, 'Idempotency-Key': 'agregar-2' });
    assert.equal((await api('GET', `/api/pedidos/${pedido.id}`, undefined, pame.auth)).body.detalles[0].cantidad, 4);
  });

  it('si el primer intento falló, el reintento con la misma clave se procesa de nuevo', async () => {
    const pame = await comensal();
    const { body: pedido } = await pedir(pame, [{ productoId: 1, cantidad: 1 }]);
    const clave = { ...pame.auth, 'Idempotency-Key': 'agregar-x' };
    const fallido = await api('POST', `/api/pedidos/${pedido.id}/items`, { items: [{ productoId: 9, cantidad: 1 }] }, clave); // agotado
    assert.equal(fallido.status, 409);
    const reintento = await api('POST', `/api/pedidos/${pedido.id}/items`, { items: [{ productoId: 5, cantidad: 1 }] }, clave);
    assert.equal(reintento.status, 200);
    assert.equal(reintento.body.detalles.length, 2);
  });

  it('cocina y mesero tocan dos veces el mismo botón: un solo cambio, sin saltarse pasos', async () => {
    const pame = await mesaLlena();
    const cocina = await login('cocina', 'demo-cocina');
    const meseroA = await login('mesero.a', 'demo-mesero');
    const { body: pedido } = await pedir(pame, [{ productoId: 1, cantidad: 1 }]);
    const detalle = pedido.detalles[0].detalleId;
    const cocinar = (estado) => api('PATCH', `/api/cocina/detalles/${detalle}/estado`, { estado }, cocina);

    const inicio = await Promise.all([cocinar('en_preparacion'), cocinar('en_preparacion')]);
    assert.deepEqual(inicio.map((r) => r.status), [200, 200]);
    const listo = await Promise.all([cocinar('listo'), cocinar('listo')]);
    assert.deepEqual(listo.map((r) => r.status), [200, 200]);

    const entregar = () => api('PATCH', `/api/meseros/detalles/${detalle}/entrega`, { estado: 'entregado' }, meseroA);
    const entregas = await Promise.all([entregar(), entregar()]);
    assert.deepEqual(entregas.map((r) => r.status), [200, 200]);
    const final = (await api('GET', `/api/pedidos/${pedido.id}`, undefined, pame.auth)).body;
    assert.equal(final.estado, 'entregado');
    assert.equal(final.detalles[0].estado, 'entregado');
    assert.equal(final.total, 35); // la entrega nunca cambia el precio
  });

  it('una respuesta perdida no deja al comensal sin saber: puede consultar su pedido y su cuenta', async () => {
    const pame = await comensal();
    const clave = { 'Idempotency-Key': 'perdida-1' };
    await pedir(pame, [{ productoId: 4, cantidad: 3 }], clave); // la respuesta "no llegó"
    const cuenta = (await api('GET', `/api/comensales/${pame.id}/cuenta`, undefined, pame.auth)).body;
    assert.equal(cuenta.total, 24);
    assert.equal((await pedir(pame, [{ productoId: 4, cantidad: 3 }], clave)).status, 200); // reintento seguro
    assert.equal((await api('GET', `/api/comensales/${pame.id}/cuenta`, undefined, pame.auth)).body.total, 24);
  });
});
