import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { levantarApi } from './helpers.js';

let api;
let cerrar;
beforeEach(async () => {
  ({ api, cerrar } = await levantarApi({ env: { AUTH_REQUERIDA: 'true', AUTH_SECRETO: 's'.repeat(40) } }));
});
afterEach(async () => { await cerrar(); });

const bearer = (token) => ({ Authorization: `Bearer ${token}` });
async function login(usuario, clave) {
  return bearer((await api('POST', '/api/auth/login', { usuario, clave })).body.token);
}
async function comensal(mesaId, nombre) {
  const { body } = await api('POST', '/api/comensales', { mesaId, nombre });
  return { ...body, auth: bearer(body.token) };
}

/**
 * Mesa 05 llena (4 personas) → Mesero A. Pame pide 2 Silpanchos (35) y 1 Limonada (12); Luis 1 Silpancho.
 */
async function escenario() {
  const pame = await comensal('05', 'Pame');
  const luis = await comensal('05', 'Luis');
  await comensal('05', 'Ana');
  await comensal('05', 'Leo');
  const { body: pedidoPame } = await api('POST', '/api/pedidos', {
    mesaId: '05', comensalId: pame.id, items: [{ productoId: 1, cantidad: 2 }, { productoId: 5, cantidad: 1 }],
  }, pame.auth);
  const { body: pedidoLuis } = await api('POST', '/api/pedidos', { mesaId: '05', comensalId: luis.id, items: [{ productoId: 1, cantidad: 1 }] }, luis.auth);
  const cocina = await login('cocina', 'demo-cocina');
  const meseroA = await login('mesero.a', 'demo-mesero');
  const meseroB = await login('mesero.b', 'demo-mesero');
  const admin = await login('admin', 'demo-admin');
  const preparar = async (detalleId) => {
    await api('PATCH', `/api/cocina/detalles/${detalleId}/estado`, { estado: 'en_preparacion' }, cocina);
    await api('PATCH', `/api/cocina/detalles/${detalleId}/estado`, { estado: 'listo' }, cocina);
  };
  return { pame, luis, pedidoPame, pedidoLuis, cocina, meseroA, meseroB, admin, preparar };
}

describe('Mesas del mesero', () => {
  it('el mesero ve solo sus mesas con comensales, cuentas y modalidad de pago', async () => {
    const { meseroA, meseroB, pame } = await escenario();
    await api('PATCH', `/api/comensales/${pame.id}/modalidad-pago`, { modalidadPago: 'efectivo' }, pame.auth);
    const { status, body } = await api('GET', '/api/meseros/me/mesas', undefined, meseroA);
    assert.equal(status, 200);
    assert.equal(body.length, 1);
    const mesa = body[0];
    assert.equal(mesa.mesaId, '05');
    assert.equal(mesa.mesaNombre, 'Mesa 05');
    assert.equal(mesa.personas, 4);
    assert.equal(mesa.comensales.length, 4);
    const cuentaPame = mesa.comensales.find((c) => c.nombre === 'Pame');
    assert.deepEqual(cuentaPame, { comensalId: pame.id, nombre: 'Pame', total: 82, modalidadPago: 'efectivo', pagoDemoEstado: 'pendiente' });
    assert.equal(mesa.totalMesa, 117);
    assert.equal(mesa.platosListos, 0);
    assert.deepEqual((await api('GET', '/api/meseros/me/mesas', undefined, meseroB)).body, []);
  });

  it('sin token de mesero las rutas /me no responden datos', async () => {
    const { admin, cocina, pame } = await escenario();
    assert.equal((await api('GET', '/api/meseros/me/mesas')).status, 401);
    for (const auth of [admin, cocina, pame.auth]) {
      assert.equal((await api('GET', '/api/meseros/me/mesas', undefined, auth)).status, 403);
    }
  });
});

describe('Platos listos y entrega', () => {
  it('flujo completo: cocina → mesero recoge y entrega → pedido entregado', async () => {
    const { pedidoPame, meseroA, preparar } = await escenario();
    const [silpancho, limonada] = pedidoPame.detalles;
    await preparar(silpancho.detalleId);

    let listos = (await api('GET', '/api/meseros/me/platos-listos', undefined, meseroA)).body;
    assert.deepEqual(listos.map((l) => [l.detalleId, l.nombre, l.cantidad, l.mesaId, l.comensalNombre, l.estado]),
      [[silpancho.detalleId, 'Silpancho', 2, '05', 'Pame', 'listo']]);
    assert.ok(listos[0].listoEn);
    assert.equal((await api('GET', '/api/meseros/me/mesas', undefined, meseroA)).body[0].platosListos, 1);

    const recogido = await api('PATCH', `/api/meseros/detalles/${silpancho.detalleId}/entrega`, { estado: 'recogido' }, meseroA);
    assert.equal(recogido.status, 200);
    assert.equal(recogido.body.estado, 'recogido');
    await api('PATCH', `/api/meseros/detalles/${silpancho.detalleId}/entrega`, { estado: 'entregado' }, meseroA);

    await preparar(limonada.detalleId);
    const directo = await api('PATCH', `/api/meseros/detalles/${limonada.detalleId}/entrega`, { estado: 'entregado' }, meseroA);
    assert.equal(directo.body.estado, 'entregado');

    listos = (await api('GET', '/api/meseros/me/platos-listos', undefined, meseroA)).body;
    assert.equal(listos.length, 0);
    const pedido = (await api('GET', `/api/pedidos/${pedidoPame.id}`, undefined, await login('admin', 'demo-admin'))).body;
    assert.equal(pedido.estado, 'entregado');
    assert.ok(pedido.detalles.every((d) => d.recogidoEn && d.entregadoEn));
    assert.equal((await api('GET', '/api/cocina/cola', undefined, await login('cocina', 'demo-cocina'))).body.some((l) => l.pedidoId === pedidoPame.id), false);
  });

  it('otro mesero no puede tocar platos de una mesa ajena (403)', async () => {
    const { pedidoPame, meseroB, preparar } = await escenario();
    await preparar(pedidoPame.detalles[0].detalleId);
    const { status, body } = await api('PATCH', `/api/meseros/detalles/${pedidoPame.detalles[0].detalleId}/entrega`, { estado: 'recogido' }, meseroB);
    assert.equal(status, 403);
    assert.equal(body.codigo, 'SIN_PERMISO');
  });

  it('no se entrega un plato que cocina no terminó; repetir es idempotente; valores inválidos 400', async () => {
    const { pedidoPame, meseroA, preparar } = await escenario();
    const id = pedidoPame.detalles[0].detalleId;
    const antes = await api('PATCH', `/api/meseros/detalles/${id}/entrega`, { estado: 'entregado' }, meseroA);
    assert.equal(antes.status, 409);
    assert.equal(antes.body.codigo, 'TRANSICION_INVALIDA');
    assert.equal((await api('PATCH', `/api/meseros/detalles/${id}/entrega`, { estado: 'listo' }, meseroA)).status, 400);
    await preparar(id);
    await api('PATCH', `/api/meseros/detalles/${id}/entrega`, { estado: 'entregado' }, meseroA);
    const repetido = await api('PATCH', `/api/meseros/detalles/${id}/entrega`, { estado: 'entregado' }, meseroA);
    assert.equal(repetido.status, 200);
    const atras = await api('PATCH', `/api/meseros/detalles/${id}/entrega`, { estado: 'recogido' }, meseroA);
    assert.equal(atras.status, 409);
  });

  it('el mesero no puede usar cocina ni cambiar precios', async () => {
    const { pedidoPame, meseroA } = await escenario();
    assert.equal((await api('PATCH', `/api/cocina/detalles/${pedidoPame.detalles[0].detalleId}/estado`, { estado: 'en_preparacion' }, meseroA)).status, 403);
    assert.equal((await api('PATCH', `/api/pedidos/${pedidoPame.id}/estado`, { estado: 'cancelado' }, meseroA)).status, 403);
  });
});

describe('Cuenta individual y pago simulado', () => {
  it('el comensal ve su cuenta con el estado de cada plato', async () => {
    const { pame, preparar, pedidoPame } = await escenario();
    await preparar(pedidoPame.detalles[1].detalleId);
    const { status, body } = await api('GET', `/api/comensales/${pame.id}/cuenta`, undefined, pame.auth);
    assert.equal(status, 200);
    assert.equal(body.total, 82);
    assert.equal(body.modalidadPago, 'sin_definir');
    assert.equal(body.pedidos.length, 1);
    assert.deepEqual(body.pedidos[0].detalles.map((d) => [d.nombre, d.cantidad, d.subtotal, d.estado]),
      [['Silpancho', 2, 70, 'pendiente'], ['Limonada', 1, 12, 'listo']]);
  });

  it('la cuenta la ven el comensal, su mesero y el admin; nadie más', async () => {
    const { pame, luis, meseroA, meseroB, admin, cocina } = await escenario();
    const ruta = `/api/comensales/${pame.id}/cuenta`;
    for (const auth of [pame.auth, meseroA, admin]) assert.equal((await api('GET', ruta, undefined, auth)).status, 200);
    for (const auth of [luis.auth, meseroB, cocina]) assert.equal((await api('GET', ruta, undefined, auth)).status, 403);
    assert.equal((await api('GET', ruta)).status, 401);
  });

  it('el comensal declara su modalidad; valores fuera de lista 400; otro comensal 403', async () => {
    const { pame, luis } = await escenario();
    const ok = await api('PATCH', `/api/comensales/${pame.id}/modalidad-pago`, { modalidadPago: 'qr_simulado' }, pame.auth);
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body, { comensalId: pame.id, modalidadPago: 'qr_simulado', simulado: true });
    assert.equal((await api('PATCH', `/api/comensales/${pame.id}/modalidad-pago`, { modalidadPago: 'tarjeta' }, pame.auth)).status, 400);
    assert.equal((await api('PATCH', `/api/comensales/${pame.id}/modalidad-pago`, { modalidadPago: 'efectivo' }, luis.auth)).status, 403);
  });

  it('el mesero registra el pago simulado de su mesa; luego la modalidad ya no cambia', async () => {
    const { pame, meseroA, meseroB } = await escenario();
    await api('PATCH', `/api/comensales/${pame.id}/modalidad-pago`, { modalidadPago: 'efectivo' }, pame.auth);
    assert.equal((await api('PATCH', `/api/meseros/comensales/${pame.id}/pago-demo`, { estado: 'registrado_demo' }, meseroB)).status, 403);
    assert.equal((await api('PATCH', `/api/meseros/comensales/${pame.id}/pago-demo`, { estado: 'pagado' }, meseroA)).status, 400);
    const { status, body } = await api('PATCH', `/api/meseros/comensales/${pame.id}/pago-demo`, { estado: 'registrado_demo' }, meseroA);
    assert.equal(status, 200);
    assert.equal(body.simulado, true);
    assert.equal(body.pagoDemoEstado, 'registrado_demo');
    assert.ok(body.pagoDemoEn);
    const cambio = await api('PATCH', `/api/comensales/${pame.id}/modalidad-pago`, { modalidadPago: 'qr_simulado' }, pame.auth);
    assert.equal(cambio.status, 409);
    assert.equal(cambio.body.codigo, 'PAGO_REGISTRADO');
    const mesa = (await api('GET', '/api/meseros/me/mesas', undefined, meseroA)).body[0];
    assert.equal(mesa.comensales.find((c) => c.comensalId === pame.id).pagoDemoEstado, 'registrado_demo');
  });

  it('tras una reasignación, el mesero anterior pierde la mesa y el nuevo la ve', async () => {
    const { pame, meseroA, meseroB, admin } = await escenario();
    await api('PATCH', `/api/sesiones/${pame.sesionId}/mesero`, { meseroId: 1002, motivo: 'Cambio de turno' }, admin);
    assert.deepEqual((await api('GET', '/api/meseros/me/mesas', undefined, meseroA)).body, []);
    assert.equal((await api('GET', '/api/meseros/me/mesas', undefined, meseroB)).body[0].mesaId, '05');
    assert.equal((await api('GET', `/api/comensales/${pame.id}/cuenta`, undefined, meseroA)).status, 403);
  });
});
