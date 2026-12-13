import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { elegirMesero } from '../src/domain/sesiones.js';
import { DATOS_INICIALES } from '../src/repositories/memory/datos-iniciales.js';
import { crearRepositoriosMemoria } from '../src/repositories/memory/index.js';
import { levantarApi } from './helpers.js';

let api;
let cerrar;
afterEach(async () => { await cerrar?.(); cerrar = undefined; });

async function iniciar(datos = DATOS_INICIALES) {
  ({ api, cerrar } = await levantarApi({ repositorios: crearRepositoriosMemoria(datos) }));
}

async function registrar(mesaId, nombre) {
  const { status, body } = await api('POST', '/api/comensales', { mesaId, nombre });
  assert.equal(status, 201, JSON.stringify(body));
  return body;
}

/** Registra n comensales en la mesa y devuelve el último. */
async function llenar(mesaId, n) {
  let ultimo;
  for (let i = 1; i <= n; i += 1) ultimo = await registrar(mesaId, `Persona ${i}`);
  return ultimo;
}

const sesion = (id) => api('GET', `/api/sesiones/${id}`).then((r) => r.body);

describe('Regla de elección de mesero', () => {
  it('elige al activo con menos mesas y desempata por id', () => {
    assert.equal(elegirMesero([
      { id: 3, activo: true, mesasActivas: 0 }, { id: 1, activo: true, mesasActivas: 1 }, { id: 2, activo: true, mesasActivas: 0 },
    ]), 2);
    assert.equal(elegirMesero([{ id: 1, activo: false, mesasActivas: 0 }]), null);
  });
});

describe('Sesión de mesa y asignación automática', () => {
  it('el primer comensal abre la sesión en "formando" y sin mesero', async () => {
    await iniciar();
    const comensal = await registrar('05', 'Pame');
    assert.ok(comensal.sesionId);
    assert.equal(comensal.modalidadPago, 'sin_definir');
    const s = await sesion(comensal.sesionId);
    assert.equal(s.estado, 'formando');
    assert.equal(s.personas, 1);
    assert.equal(s.mesero, null);
  });

  it('todos los comensales del grupo comparten la misma sesión', async () => {
    await iniciar();
    const a = await registrar('05', 'Pame');
    const b = await registrar('05', 'Luis');
    const otra = await registrar('06', 'Ana');
    assert.equal(a.sesionId, b.sesionId);
    assert.notEqual(a.sesionId, otra.sesionId);
  });

  it('al llegar a la capacidad se completa y se asigna un mesero (R3, R4)', async () => {
    await iniciar();
    const ultimo = await llenar('05', 4);
    const s = await sesion(ultimo.sesionId);
    assert.equal(s.estado, 'en_servicio');
    assert.equal(s.personas, 4);
    assert.deepEqual(s.mesero, { id: 1001, nombre: 'Mesero Piloto A' });
    assert.ok(s.confirmadaCompletaEn);
  });

  it('reparte las mesas: el siguiente grupo recibe al mesero con menos mesas', async () => {
    await iniciar();
    const m5 = await llenar('05', 4);
    const m6 = await llenar('06', 4);
    assert.equal((await sesion(m5.sesionId)).mesero.id, 1001);
    assert.equal((await sesion(m6.sesionId)).mesero.id, 1002);
  });

  it('el administrador puede confirmar la mesa completa antes de llenarse', async () => {
    await iniciar();
    const comensal = await registrar('05', 'Pame');
    const { status, body } = await api('PATCH', `/api/sesiones/${comensal.sesionId}/completar`);
    assert.equal(status, 200);
    assert.equal(body.estado, 'en_servicio');
    assert.equal(body.mesero.id, 1001);
  });

  it('completar dos veces (o a la vez) no asigna dos meseros', async () => {
    await iniciar();
    const comensal = await registrar('05', 'Pame');
    const respuestas = await Promise.all([1, 2, 3].map(() => api('PATCH', `/api/sesiones/${comensal.sesionId}/completar`)));
    assert.ok(respuestas.every((r) => r.status === 200));
    const historial = (await api('GET', `/api/sesiones/${comensal.sesionId}/asignaciones`)).body;
    assert.equal(historial.length, 1);
    assert.equal(historial[0].origen, 'automatica');
  });

  it('sin meseros activos la mesa queda completa y sin mesero (R7)', async () => {
    await iniciar({ ...DATOS_INICIALES, meseros: [{ id: 1, nombre: 'Fuera de turno', activo: false }] });
    const ultimo = await llenar('05', 4);
    const s = await sesion(ultimo.sesionId);
    assert.equal(s.estado, 'completa');
    assert.equal(s.mesero, null);
  });

  it('el pedido llega a cocina aunque la mesa no tenga mesero (R1)', async () => {
    await iniciar();
    const comensal = await registrar('05', 'Pame');
    await api('POST', '/api/pedidos', { mesaId: '05', comensalId: comensal.id, items: [{ productoId: 1, cantidad: 1 }] });
    assert.equal((await api('GET', '/api/cocina/cola')).body.length, 1);
  });
});

describe('Reasignación con historial', () => {
  it('cambia de mesero y conserva la asignación anterior como finalizada', async () => {
    await iniciar();
    const ultimo = await llenar('05', 4);
    const { status, body } = await api('PATCH', `/api/sesiones/${ultimo.sesionId}/mesero`, { meseroId: 1002, motivo: 'Mesero A salió de turno' });
    assert.equal(status, 200);
    assert.equal(body.mesero.id, 1002);
    const historial = (await api('GET', `/api/sesiones/${ultimo.sesionId}/asignaciones`)).body;
    assert.deepEqual(historial.map((a) => [a.meseroId, a.origen, a.estado]), [
      [1001, 'automatica', 'finalizada'], [1002, 'manual', 'activa'],
    ]);
    assert.equal(historial[1].motivo, 'Mesero A salió de turno');
    assert.equal(historial[1].meseroNombre, 'Mesero Piloto B');
    assert.ok(historial[0].finalizadaEn);
  });

  it('valida el mesero: inexistente 404, inactivo 409, id inválido 400', async () => {
    await iniciar({ ...DATOS_INICIALES, meseros: [...DATOS_INICIALES.meseros, { id: 2000, nombre: 'Inactivo', activo: false }] });
    const comensal = await registrar('05', 'Pame');
    const id = comensal.sesionId;
    assert.equal((await api('PATCH', `/api/sesiones/${id}/mesero`, { meseroId: 9999 })).status, 404);
    const inactivo = await api('PATCH', `/api/sesiones/${id}/mesero`, { meseroId: 2000 });
    assert.equal(inactivo.status, 409);
    assert.equal(inactivo.body.codigo, 'SIN_MESERO_DISPONIBLE');
    assert.equal((await api('PATCH', `/api/sesiones/${id}/mesero`, { meseroId: 'x' })).status, 400);
    assert.equal((await api('PATCH', `/api/sesiones/${id}/mesero`, { meseroId: 1001, motivo: 'x'.repeat(121) })).status, 400);
  });

  it('reasignar al mismo mesero no agrega historial', async () => {
    await iniciar();
    const ultimo = await llenar('05', 4);
    await api('PATCH', `/api/sesiones/${ultimo.sesionId}/mesero`, { meseroId: 1001 });
    assert.equal((await api('GET', `/api/sesiones/${ultimo.sesionId}/asignaciones`)).body.length, 1);
  });
});

describe('Cierre de sesión', () => {
  it('no cierra si quedan platos sin entregar', async () => {
    await iniciar();
    const comensal = await registrar('05', 'Pame');
    await api('POST', '/api/pedidos', { mesaId: '05', comensalId: comensal.id, items: [{ productoId: 1, cantidad: 1 }] });
    const { status, body } = await api('PATCH', `/api/sesiones/${comensal.sesionId}/cerrar`);
    assert.equal(status, 409);
    assert.equal(body.codigo, 'PEDIDOS_PENDIENTES');
  });

  it('al cerrar libera al mesero, la mesa recibe un grupo nuevo y el grupo anterior ya no pide', async () => {
    await iniciar();
    const ultimo = await llenar('05', 4);
    const { pedido } = { pedido: (await api('POST', '/api/pedidos', { mesaId: '05', comensalId: ultimo.id, items: [{ productoId: 1, cantidad: 1 }] })).body };
    await api('PATCH', `/api/pedidos/${pedido.id}/estado`, { estado: 'cancelado' });

    const cierre = await api('PATCH', `/api/sesiones/${ultimo.sesionId}/cerrar`);
    assert.equal(cierre.status, 200);
    assert.equal(cierre.body.estado, 'cerrada');
    assert.equal(cierre.body.mesero, null);
    assert.equal((await api('GET', '/api/admin/meseros')).body.find((m) => m.id === 1001).mesasActivas, 0);

    const repetido = await api('PATCH', `/api/sesiones/${ultimo.sesionId}/cerrar`);
    assert.equal(repetido.body.codigo, 'SESION_CERRADA');
    const tarde = await api('POST', '/api/pedidos', { mesaId: '05', comensalId: ultimo.id, items: [{ productoId: 1, cantidad: 1 }] });
    assert.equal(tarde.status, 409);
    assert.equal(tarde.body.codigo, 'SESION_CERRADA');

    const nuevo = await registrar('05', 'Grupo nuevo');
    assert.notEqual(nuevo.sesionId, ultimo.sesionId);
  });
});

describe('Panel: ocupación y meseros', () => {
  it('muestra cada mesa con su sesión, mesero y pedidos activos', async () => {
    await iniciar();
    const ultimo = await llenar('05', 4);
    await api('POST', '/api/pedidos', { mesaId: '05', comensalId: ultimo.id, items: [{ productoId: 1, cantidad: 1 }] });
    const { status, body } = await api('GET', '/api/admin/mesas');
    assert.equal(status, 200);
    assert.equal(body.length, 8);
    const m5 = body.find((m) => m.mesaId === '05');
    assert.equal(m5.capacidad, 4);
    assert.equal(m5.sesion.estado, 'en_servicio');
    assert.equal(m5.sesion.personas, 4);
    assert.deepEqual(m5.mesero, { id: 1001, nombre: 'Mesero Piloto A' });
    assert.equal(m5.pedidosActivos, 1);
    const m6 = body.find((m) => m.mesaId === '06');
    assert.equal(m6.sesion, null);
    assert.equal(m6.mesero, null);
  });

  it('lista los meseros con su carga', async () => {
    await iniciar();
    await llenar('05', 4);
    const { body } = await api('GET', '/api/admin/meseros');
    assert.deepEqual(body.map((m) => [m.id, m.activo, m.mesasActivas]), [[1001, true, 1], [1002, true, 0], [1003, true, 0]]);
  });

  it('una sesión inexistente responde 404', async () => {
    await iniciar();
    assert.equal((await api('GET', '/api/sesiones/999')).status, 404);
    assert.equal((await api('PATCH', '/api/sesiones/999/completar')).status, 404);
  });
});
