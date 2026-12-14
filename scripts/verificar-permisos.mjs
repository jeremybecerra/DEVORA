// Prueba de caja negra local. No imprime claves ni tokens ni modifica pedidos.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
const base = 'http://localhost:3001/api';
async function solicitar(ruta, opciones = {}) {
    return fetch(base + ruta, { ...opciones, redirect: 'error', signal: AbortSignal.timeout(5000) });
}
async function verificar(ruta, esperado, token) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const respuesta = await solicitar(ruta, { headers });
    assert.equal(respuesta.status, esperado, `${ruta}: HTTP esperado ${esperado}, recibido ${respuesta.status}`);
    if (esperado === 200) assert.ok(Array.isArray(await respuesta.json()), `${ruta}: se esperaba una lista`);
    else await respuesta.body?.cancel();
    console.log(`OK ${ruta} -> HTTP ${esperado}`);
}
async function login(usuario, clave, rol) {
    const respuesta = await solicitar('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, clave }) });
    assert.equal(respuesta.status, 200, `No se pudo iniciar sesión como ${rol}`);
    const datos = await respuesta.json();
    assert.equal(datos.rol, rol);
    assert.ok(typeof datos.token === 'string' && datos.token.length > 0);
    return datos.token;
}
try {
    const argumentos = process.argv.slice(2);
    if (argumentos.length > 1 || (argumentos.length === 1 && argumentos[0] !== '--mysql')) {
        throw new Error('Uso: node scripts/verificar-permisos.mjs [--mysql]');
    }
    const fuenteDatos = argumentos[0] === '--mysql' ? 'mysql' : 'memory';
    let cuentas = {
        cocina: { usuario: 'cocina', clave: 'demo-cocina' },
        admin: { usuario: 'admin', clave: 'demo-admin' },
        mesero: { usuario: 'mesero.a', clave: 'demo-mesero' }
    };
    if (fuenteDatos === 'mysql') {
        const archivoEnv = fileURLToPath(new URL('../backend/.env', import.meta.url));
        const configuracion = {
            ...(existsSync(archivoEnv) ? parseEnv(readFileSync(archivoEnv, 'utf8')) : {}),
            ...process.env
        };
        cuentas = {};
        for (const rol of ['cocina', 'admin', 'mesero']) {
            const prefijo = `PILOTO_${rol.toUpperCase()}`;
            const usuario = configuracion[`${prefijo}_USUARIO`];
            const clave = configuracion[`${prefijo}_CLAVE`];
            if (!usuario || !clave) throw new Error(`Faltan ${prefijo}_USUARIO y/o ${prefijo}_CLAVE en backend/.env o en la terminal.`);
            cuentas[rol] = { usuario, clave };
        }
    }
    const salud = await solicitar('/salud');
    assert.equal(salud.status, 200, 'Servidor no disponible');
    const datosSalud = await salud.json();
    assert.equal(datosSalud.fuenteDatos, fuenteDatos, 'El servidor no utiliza la fuente de datos solicitada');
    console.log(`Servidor disponible en modo ${fuenteDatos}.`);
    await verificar('/admin/mesas', 401);
    await verificar('/cocina/cola', 401);
    await verificar('/pedidos', 401);
    const cocina = await login(cuentas.cocina.usuario, cuentas.cocina.clave, 'cocina');
    const admin = await login(cuentas.admin.usuario, cuentas.admin.clave, 'admin');
    const mesero = await login(cuentas.mesero.usuario, cuentas.mesero.clave, 'mesero');
    console.log('Rol cocina:');
    await verificar('/cocina/cola', 200, cocina);
    await verificar('/admin/mesas', 403, cocina);
    await verificar('/pedidos', 403, cocina);
    console.log('Rol mesero:');
    await verificar('/meseros/me/mesas', 200, mesero);
    await verificar('/admin/mesas', 403, mesero);
    await verificar('/cocina/cola', 403, mesero);
    console.log('Rol admin:');
    await verificar('/admin/mesas', 200, admin);
    await verificar('/admin/meseros', 200, admin);
    await verificar('/pedidos', 200, admin);
    await verificar('/cocina/cola', 200, admin);
    console.log('13 verificaciones de acceso aprobadas.');
} catch (error) { console.error('FALLO:', error.message); process.exitCode = 1; }
