import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { firmarToken, hashClave, verificarClave, verificarToken } from '../src/domain/seguridad.js';
import { LimiteIntentos } from '../src/domain/limite-intentos.js';
import { levantarApi } from './helpers.js';

let api;
let cerrar;
afterEach(async () => { await cerrar?.(); cerrar = undefined; });

const SECRETO = 'x'.repeat(40);
async function iniciar(authRequerida) {
  ({ api, cerrar } = await levantarApi({ env: { AUTH_REQUERIDA: String(authRequerida), AUTH_SECRETO: SECRETO } }));
}

async function login(usuario, clave) {
  const { status, body } = await api('POST', '/api/auth/login', { usuario, clave });
  assert.equal(status, 200, JSON.stringify(body));
  return { Authorization: `Bearer ${body.token}` };
}

async function comensal(mesaId = '05', nombre = 'Pame') {
  const { body } = await api('POST', '/api/comensales', { mesaId, nombre });
  return { ...body, auth: { Authorization: `Bearer ${body.token}` } };
}

describe('Claves y tokens', () => {
  it('la clave se guarda con hash y se verifica', () => {
    const hash = hashClave('demo-cocina');
    assert.match(hash, /^scrypt\$/);
    assert.ok(!hash.includes('demo-cocina'));
    assert.ok(verificarClave('demo-cocina', hash));
    assert.ok(!verificarClave('otra', hash));
    assert.ok(!verificarClave('demo-cocina', 'basura'));
  });
  it('un token alterado, firmado con otro secreto o vencido no vale', () => {
    const { token } = firmarToken({ rol: 'admin' }, SECRETO, 60_000);
    assert.equal(verificarToken(token, SECRETO).rol, 'admin');
    const [cuerpo, firma] = token.split('.');
    const falso = Buffer.from(JSON.stringify({ rol: 'admin', exp: Date.now() + 1e9 })).toString('base64url');
    assert.equal(verificarToken(`${falso}.${firma}`, SECRETO), null);
    assert.equal(verificarToken(token, 'y'.repeat(40)), null);
    assert.equal(verificarToken(token, SECRETO, Date.now() + 120_000), null);
    assert.equal(verificarToken(`${cuerpo}`, SECRETO), null);
  });
});

describe('Login del personal', () => {
  it('devuelve token, rol y meseroId', async () => {
    await iniciar(true);
    const { status, body } = await api('POST', '/api/auth/login', { usuario: 'Mesero.A', clave: 'demo-mesero' });
    assert.equal(status, 200);
    assert.equal(body.rol, 'mesero');
    assert.equal(body.meseroId, 1001);
    assert.ok(body.token && body.expiraEn);
    assert.ok(!('claveHash' in body));
    const yo = await api('GET', '/api/auth/yo', undefined, { Authorization: `Bearer ${body.token}` });
    assert.equal(yo.body.nombre, 'Mesero Piloto A');
  });
  it('clave incorrecta o usuario inexistente: 401 con el mismo mensaje', async () => {
    await iniciar(true);
    const mala = await api('POST', '/api/auth/login', { usuario: 'admin', clave: 'nop' });
    const nadie = await api('POST', '/api/auth/login', { usuario: 'nadie', clave: 'nop' });
    assert.equal(mala.status, 401);
    assert.equal(nadie.status, 401);
    assert.equal(mala.body.codigo, 'NO_AUTENTICADO');
    assert.equal(mala.body.mensaje, nadie.body.mensaje);
    assert.equal((await api('POST', '/api/auth/login', { usuario: 'admin' })).status, 400);
  });
  it('/auth/yo sin token responde 401; con token roto también', async () => {
    await iniciar(false);
    assert.equal((await api('GET', '/api/auth/yo')).status, 401);
    assert.equal((await api('GET', '/api/cocina/cola', undefined, { Authorization: 'Bearer abc.def' })).status, 401);
    assert.equal((await api('GET', '/api/cocina/cola', undefined, { Authorization: 'Basic abc' })).status, 401);
  });
});

describe('Permisos por rol con AUTH_REQUERIDA=true', () => {
  it('sin token, las rutas del personal y los pedidos responden 401; registrarse y ver el menú siguen abiertos', async () => {
    await iniciar(true);
    for (const ruta of ['/api/cocina/cola', '/api/admin/mesas', '/api/admin/meseros', '/api/pedidos', '/api/mesas/05/pedidos']) {
      assert.equal((await api('GET', ruta)).status, 401, ruta);
    }
    assert.equal((await api('GET', '/api/productos')).status, 200);
    assert.equal((await api('GET', '/api/mesas')).status, 200);
    const nuevo = await comensal();
    assert.ok(nuevo.token);
    const datos = { mesaId: '05', comensalId: nuevo.id, items: [{ productoId: 1, cantidad: 1 }] };
    assert.equal((await api('POST', '/api/pedidos', datos)).status, 401);
    const pedido = await api('POST', '/api/pedidos', datos, nuevo.auth);
    assert.equal(pedido.status, 201);
    // Saber el número de un pedido ya no basta para verlo ni para agregarle productos.
    assert.equal((await api('GET', `/api/pedidos/${pedido.body.id}`)).status, 401);
    assert.equal((await api('POST', `/api/pedidos/${pedido.body.id}/items`, { items: [{ productoId: 5, cantidad: 1 }] })).status, 401);
    assert.equal((await api('GET', `/api/pedidos/${pedido.body.id}`, undefined, nuevo.auth)).status, 200);
  });

  it('el pedido de un comensal lo ve él y el admin; mesero y cocina no', async () => {
    await iniciar(true);
    const c = await comensal();
    const { body: pedido } = await api('POST', '/api/pedidos', { mesaId: '05', comensalId: c.id, items: [{ productoId: 1, cantidad: 1 }] }, c.auth);
    assert.equal((await api('GET', `/api/pedidos/${pedido.id}`, undefined, await login('admin', 'demo-admin'))).status, 200);
    assert.equal((await api('GET', `/api/pedidos/${pedido.id}`, undefined, await login('mesero.a', 'demo-mesero'))).status, 403);
    assert.equal((await api('GET', `/api/pedidos/${pedido.id}`, undefined, await login('cocina', 'demo-cocina'))).status, 403);
  });

  it('cocina ve la cola pero no el panel, y no ve importes', async () => {
    await iniciar(true);
    const c = await comensal();
    await api('POST', '/api/pedidos', { mesaId: '05', comensalId: c.id, items: [{ productoId: 1, cantidad: 1 }] }, c.auth);
    const cocina = await login('cocina', 'demo-cocina');
    const cola = await api('GET', '/api/cocina/cola', undefined, cocina);
    assert.equal(cola.status, 200);
    assert.ok(!('precio' in cola.body[0]));
    assert.equal((await api('PATCH', `/api/cocina/detalles/${cola.body[0].detalleId}/estado`, { estado: 'en_preparacion' }, cocina)).status, 200);
    assert.equal((await api('GET', '/api/pedidos', undefined, cocina)).status, 403);
    assert.equal((await api('GET', '/api/admin/mesas', undefined, cocina)).status, 403);
    assert.equal((await api('PATCH', '/api/pedidos/1/estado', { estado: 'cancelado' }, cocina)).status, 403);
  });

  it('mesero y comensal no pueden usar cocina ni el panel', async () => {
    await iniciar(true);
    const mesero = await login('mesero.a', 'demo-mesero');
    const c = await comensal();
    for (const auth of [mesero, c.auth]) {
      assert.equal((await api('GET', '/api/cocina/cola', undefined, auth)).status, 403);
      assert.equal((await api('PATCH', '/api/sesiones/1/mesero', { meseroId: 1002 }, auth)).status, 403);
      assert.equal((await api('GET', '/api/pedidos', undefined, auth)).status, 403);
    }
  });

  it('admin accede al panel, sesiones y cocina', async () => {
    await iniciar(true);
    const admin = await login('admin', 'demo-admin');
    const c = await comensal();
    assert.equal((await api('GET', '/api/admin/mesas', undefined, admin)).status, 200);
    assert.equal((await api('GET', '/api/pedidos', undefined, admin)).status, 200);
    assert.equal((await api('GET', '/api/cocina/cola', undefined, admin)).status, 200);
    assert.equal((await api('PATCH', `/api/sesiones/${c.sesionId}/completar`, undefined, admin)).status, 200);
  });

  it('un comensal con token no puede pedir ni ver pedidos como otro comensal', async () => {
    await iniciar(true);
    const pame = await comensal('05', 'Pame');
    const luis = await comensal('05', 'Luis');
    const ajeno = await api('POST', '/api/pedidos', { mesaId: '05', comensalId: luis.id, items: [{ productoId: 1, cantidad: 1 }] }, pame.auth);
    assert.equal(ajeno.status, 403);
    assert.equal(ajeno.body.codigo, 'SIN_PERMISO');
    const { body: pedidoLuis } = await api('POST', '/api/pedidos', { mesaId: '05', comensalId: luis.id, items: [{ productoId: 1, cantidad: 1 }] }, luis.auth);
    assert.equal((await api('GET', `/api/pedidos/${pedidoLuis.id}`, undefined, pame.auth)).status, 403);
    assert.equal((await api('POST', `/api/pedidos/${pedidoLuis.id}/items`, { items: [{ productoId: 5, cantidad: 1 }] }, pame.auth)).status, 403);
    assert.equal((await api('GET', `/api/comensales/${luis.id}`, undefined, pame.auth)).status, 403);
    assert.equal((await api('GET', `/api/pedidos/${pedidoLuis.id}`, undefined, luis.auth)).status, 200);
  });
});

describe('Límite de intentos de login', () => {
  const fallar = (usuario = 'cocina') => api('POST', '/api/auth/login', { usuario, clave: 'equivocada' });

  it('tras 5 fallos responde 429 con Retry-After, aunque la clave sea correcta', async () => {
    await iniciar(true);
    for (let i = 0; i < 5; i += 1) assert.equal((await fallar()).status, 401);
    const bloqueado = await api('POST', '/api/auth/login', { usuario: 'cocina', clave: 'demo-cocina' });
    assert.equal(bloqueado.status, 429);
    assert.equal(bloqueado.body.codigo, 'DEMASIADOS_INTENTOS');
    assert.match(bloqueado.body.mensaje, /Espera 15 minutos/);
    assert.ok(Number(bloqueado.headers.get('retry-after')) > 0);
    // Mayúsculas o espacios no esquivan el bloqueo.
    assert.equal((await api('POST', '/api/auth/login', { usuario: ' COCINA ', clave: 'demo-cocina' })).status, 429);
  });

  it('el bloqueo de un usuario no afecta a otro, y un acierto reinicia la cuenta', async () => {
    await iniciar(true);
    for (let i = 0; i < 5; i += 1) await fallar('cocina');
    await login('mesero.a', 'demo-mesero');
    for (let i = 0; i < 4; i += 1) await fallar('mesero.b');
    await login('mesero.b', 'demo-mesero');
    for (let i = 0; i < 4; i += 1) assert.equal((await fallar('mesero.b')).status, 401);
  });

  it('quien prueba muchos usuarios desde la misma IP también queda bloqueado', async () => {
    await iniciar(true);
    for (let i = 0; i < 20; i += 1) assert.equal((await fallar(`usuario${i}`)).status, 401);
    assert.equal((await fallar('otro')).status, 429);
    assert.equal((await api('POST', '/api/auth/login', { usuario: 'admin', clave: 'demo-admin' })).status, 429);
  });

  it('el bloqueo vence solo al pasar el tiempo', () => {
    let ahora = 0;
    const limite = new LimiteIntentos({ maximo: 3, ventanaMs: 60_000, ahora: () => ahora });
    limite.registrarFallo('x'); limite.registrarFallo('x');
    ahora = 61_000; // la ventana pasó: los 2 fallos viejos ya no cuentan
    limite.registrarFallo('x'); limite.registrarFallo('x');
    assert.equal(limite.segundosBloqueado('x'), 0);
    limite.registrarFallo('x');
    assert.equal(limite.segundosBloqueado('x'), 60);
    ahora += 30_000;
    assert.equal(limite.segundosBloqueado('x'), 30);
    ahora += 30_000;
    assert.equal(limite.segundosBloqueado('x'), 0);
  });
});

describe('Modo desarrollo (AUTH_REQUERIDA=false)', () => {
  it('sin token todo responde, pero un token de otro rol igual recibe 403', async () => {
    await iniciar(false);
    assert.equal((await api('GET', '/api/cocina/cola')).status, 200);
    assert.equal((await api('GET', '/api/admin/mesas')).status, 200);
    const mesero = await login('mesero.a', 'demo-mesero');
    assert.equal((await api('GET', '/api/cocina/cola', undefined, mesero)).status, 403);
  });
});
