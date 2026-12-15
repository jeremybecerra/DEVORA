// Genera postman/DEVORA.postman_collection.json desde la lista de abajo y, con --probar <url>,
// ejecuta esa misma lista contra un servidor real para comprobar que cada paso responde lo esperado.
//
//   node postman/generar-coleccion.js                         → escribe la colección
//   node postman/generar-coleccion.js --probar http://localhost:3000/api
//
// El servidor debe arrancar con AUTH_REQUERIDA=true y DATA_SOURCE=memory (cuentas demo) para que
// también se comprueben los 401/403. En el piloto, cambiar las claves en las variables de Postman.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

// Cada paso: método, ruta, cuerpo, token (nombre de variable), estado esperado,
// variables que guarda (nombre → función sobre el JSON) y comprobaciones extra (texto JS de Postman + función).
const C = (nombre, pasos) => ({ nombre, pasos });
const P = (nombre, metodo, ruta, opciones = {}) => ({ nombre, metodo, ruta, ...opciones });

const CARPETAS = [
  C('0. Salud', [
    P('Salud del servidor y la base', 'GET', '/salud', { espera: 200 }),
  ]),
  C('1. Comensal (celular)', [
    P('Menú', 'GET', '/productos', { espera: 200, prueba: ['Trae productos', 'json.length > 0'] }),
    P('Registrarse en la mesa (devuelve token)', 'POST', '/comensales', {
      cuerpo: { mesaId: '{{mesaId}}', nombre: 'Pame' }, espera: 201,
      guarda: { comensalId: 'json.id', sesionId: 'json.sesionId', tokenComensal: 'json.token' },
    }),
    P('CA-01 · Confirmar pedido (con Idempotency-Key)', 'POST', '/pedidos', {
      token: 'tokenComensal', clave: 'pedido-{{comensalId}}-1',
      cuerpo: { mesaId: '{{mesaId}}', comensalId: '{{comensalId}}', items: [{ productoId: 1, cantidad: 2 }, { productoId: 5, cantidad: 1 }] },
      espera: 201, guarda: { pedidoId: 'json.id', detalleId: 'json.detalles[0].detalleId' },
      prueba: ['Total calculado en el servidor (2×35 + 12)', 'json.total === 82'],
    }),
    P('CA-18 · Reenviar el mismo pedido (mismo Idempotency-Key) → no duplica', 'POST', '/pedidos', {
      token: 'tokenComensal', clave: 'pedido-{{comensalId}}-1',
      cuerpo: { mesaId: '{{mesaId}}', comensalId: '{{comensalId}}', items: [{ productoId: 1, cantidad: 2 }, { productoId: 5, cantidad: 1 }] },
      espera: 200, prueba: ['Es el mismo pedido', "String(json.id) === pm.collectionVariables.get('pedidoId')"],
    }),
    P('Agregar productos (con Idempotency-Key)', 'POST', '/pedidos/{{pedidoId}}/items', {
      token: 'tokenComensal', clave: 'agregar-{{pedidoId}}-1', cuerpo: { items: [{ productoId: 4, cantidad: 2 }] }, espera: 200,
      prueba: ['Total actualizado', 'json.total === 98'],
    }),
    P('Ver mi pedido', 'GET', '/pedidos/{{pedidoId}}', { token: 'tokenComensal', espera: 200 }),
    P('Declarar modalidad de pago (simulada)', 'PATCH', '/comensales/{{comensalId}}/modalidad-pago', {
      token: 'tokenComensal', cuerpo: { modalidadPago: 'efectivo' }, espera: 200, prueba: ['Marcado como simulado', 'json.simulado === true'],
    }),
    P('Mi cuenta individual', 'GET', '/comensales/{{comensalId}}/cuenta', { token: 'tokenComensal', espera: 200, prueba: ['Total de la cuenta', 'json.total === 98'] }),
  ]),
  C('2. Validaciones (deben fallar)', [
    P('CA-02 · Pedido vacío → 400', 'POST', '/pedidos', { token: 'tokenComensal', cuerpo: { mesaId: '{{mesaId}}', comensalId: '{{comensalId}}', items: [] }, espera: 400 }),
    P('Cantidad fuera de rango → 400', 'POST', '/pedidos', { token: 'tokenComensal', cuerpo: { mesaId: '{{mesaId}}', comensalId: '{{comensalId}}', items: [{ productoId: 1, cantidad: 0 }] }, espera: 400 }),
    P('Producto agotado → 409', 'POST', '/pedidos', { token: 'tokenComensal', cuerpo: { mesaId: '{{mesaId}}', comensalId: '{{comensalId}}', items: [{ productoId: 9, cantidad: 1 }] }, espera: 409 }),
    P('Mesa cerrada → 409', 'POST', '/comensales', { cuerpo: { mesaId: '08', nombre: 'Ana' }, espera: 409 }),
    P('Ver un pedido sin token → 401', 'GET', '/pedidos/{{pedidoId}}', { espera: 401 }),
  ]),
  C('3. Cocina', [
    P('Login cocina', 'POST', '/auth/login', { cuerpo: { usuario: 'cocina', clave: '{{claveCocina}}' }, espera: 200, guarda: { tokenCocina: 'json.token' } }),
    P('CA-14 · Cola de cocina (sin paso del mesero)', 'GET', '/cocina/cola', {
      token: 'tokenCocina', espera: 200,
      prueba: ['El plato del pedido está en la cola', "json.some((d) => String(d.detalleId) === pm.collectionVariables.get('detalleId'))"],
    }),
    P('CA-04 · Empezar a preparar', 'PATCH', '/cocina/detalles/{{detalleId}}/estado', { token: 'tokenCocina', cuerpo: { estado: 'en_preparacion' }, espera: 200 }),
    P('Repetir el mismo estado es idempotente → 200', 'PATCH', '/cocina/detalles/{{detalleId}}/estado', {
      token: 'tokenCocina', cuerpo: { estado: 'en_preparacion' }, espera: 200,
    }),
    P('Marcar listo', 'PATCH', '/cocina/detalles/{{detalleId}}/estado', { token: 'tokenCocina', cuerpo: { estado: 'listo' }, espera: 200 }),
    P('CA-05 · Retroceder de listo a en preparación → 409', 'PATCH', '/cocina/detalles/{{detalleId}}/estado', {
      token: 'tokenCocina', cuerpo: { estado: 'en_preparacion' }, espera: 409,
    }),
    P('CA-09 · Cocina no entra al panel → 403', 'GET', '/admin/mesas', { token: 'tokenCocina', espera: 403 }),
  ]),
  C('4. Admin (panel)', [
    P('Login admin', 'POST', '/auth/login', { cuerpo: { usuario: 'admin', clave: '{{claveAdmin}}' }, espera: 200, guarda: { tokenAdmin: 'json.token' } }),
    P('CA-11 · Confirmar mesa completa → asigna mesero', 'PATCH', '/sesiones/{{sesionId}}/completar', {
      token: 'tokenAdmin', espera: 200, prueba: ['Tiene mesero', 'Boolean(json.mesero)'],
    }),
    P('Reasignar al Mesero Piloto A (deja historial)', 'PATCH', '/sesiones/{{sesionId}}/mesero', {
      token: 'tokenAdmin', cuerpo: { meseroId: 1001, motivo: 'Prueba Postman' }, espera: 200,
    }),
    P('CA-12 · Historial: una sola asignación activa', 'GET', '/sesiones/{{sesionId}}/asignaciones', {
      token: 'tokenAdmin', espera: 200, prueba: ['Una activa', "json.filter((a) => a.estado === 'activa').length === 1"],
    }),
    P('Ocupación de mesas', 'GET', '/admin/mesas', { token: 'tokenAdmin', espera: 200 }),
    P('Meseros y su carga', 'GET', '/admin/meseros', { token: 'tokenAdmin', espera: 200 }),
    P('Pedidos de la mesa', 'GET', '/mesas/{{mesaId}}/pedidos', { token: 'tokenAdmin', espera: 200 }),
  ]),
  C('5. Mesero', [
    P('Login mesero A', 'POST', '/auth/login', { cuerpo: { usuario: 'mesero.a', clave: '{{claveMesero}}' }, espera: 200, guarda: { tokenMesero: 'json.token' } }),
    P('CA-13 · Mis mesas con cuentas por persona', 'GET', '/meseros/me/mesas', {
      token: 'tokenMesero', espera: 200, prueba: ['Ve la mesa', "json.some((m) => m.mesaId === pm.collectionVariables.get('mesaId'))"],
    }),
    P('CA-16 · Platos listos', 'GET', '/meseros/me/platos-listos', { token: 'tokenMesero', espera: 200, prueba: ['Hay platos listos', 'json.length > 0'] }),
    P('CA-17 · Entregar el plato', 'PATCH', '/meseros/detalles/{{detalleId}}/entrega', {
      token: 'tokenMesero', cuerpo: { estado: 'entregado' }, espera: 200, prueba: ['Entregado', "json.estado === 'entregado'"],
    }),
    P('CA-18 · Repetir la entrega no cambia nada', 'PATCH', '/meseros/detalles/{{detalleId}}/entrega', { token: 'tokenMesero', cuerpo: { estado: 'entregado' }, espera: 200 }),
    P('Registrar pago simulado (no mueve dinero)', 'PATCH', '/meseros/comensales/{{comensalId}}/pago-demo', {
      token: 'tokenMesero', cuerpo: { estado: 'registrado_demo' }, espera: 200, prueba: ['Simulado', 'json.simulado === true'],
    }),
    P('CA-09 · Mesero no usa cocina → 403', 'GET', '/cocina/cola', { token: 'tokenMesero', espera: 403 }),
  ]),
  C('6. Seguridad', [
    P('Clave incorrecta → 401 (mismo mensaje que usuario inexistente)', 'POST', '/auth/login', { cuerpo: { usuario: 'cocina', clave: 'equivocada' }, espera: 401 }),
    P('Panel sin token → 401', 'GET', '/pedidos', { espera: 401 }),
    P('Comensal no cancela pedidos → 403', 'PATCH', '/pedidos/{{pedidoId}}/estado', { token: 'tokenComensal', cuerpo: { estado: 'cancelado' }, espera: 403 }),
  ]),
];

const VARIABLES = {
  baseUrl: 'http://localhost:3000/api', mesaId: '03',
  claveAdmin: 'demo-admin', claveCocina: 'demo-cocina', claveMesero: 'demo-mesero',
  comensalId: '', sesionId: '', pedidoId: '', detalleId: '',
  tokenComensal: '', tokenCocina: '', tokenMesero: '', tokenAdmin: '',
};

function itemPostman(p) {
  const encabezados = [];
  if (p.cuerpo) encabezados.push({ key: 'Content-Type', value: 'application/json' });
  if (p.token) encabezados.push({ key: 'Authorization', value: `Bearer {{${p.token}}}` });
  if (p.clave) encabezados.push({ key: 'Idempotency-Key', value: p.clave });
  const exec = [
    `pm.test('Responde ${p.espera}', () => pm.response.to.have.status(${p.espera}));`,
    'let json = null; try { json = pm.response.json(); } catch (e) {}',
  ];
  for (const [variable, expresion] of Object.entries(p.guarda ?? {})) {
    exec.push(`if (json) pm.collectionVariables.set('${variable}', String(${expresion}));`);
  }
  if (p.prueba) exec.push(`pm.test(${JSON.stringify(p.prueba[0])}, () => pm.expect(${p.prueba[1]}).to.be.true);`);
  return {
    name: p.nombre,
    request: {
      method: p.metodo,
      header: encabezados,
      ...(p.cuerpo ? { body: { mode: 'raw', raw: JSON.stringify(p.cuerpo, null, 2) } } : {}),
      url: `{{baseUrl}}${p.ruta}`,
      ...(p.nota ? { description: p.nota } : {}),
    },
    event: [{ listen: 'test', script: { type: 'text/javascript', exec } }],
  };
}

function coleccion() {
  return {
    info: {
      name: 'DEVORA API · Segundo parcial',
      description: 'Flujo completo comensal → cocina → admin → mesero, con validaciones y permisos. '
        + 'Ejecutar en orden (Run collection) contra un servidor con AUTH_REQUERIDA=true. '
        + 'En el piloto, cambiar claveAdmin, claveCocina y claveMesero por las reales SOLO en tu Postman (no guardarlas en el repo).',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    variable: Object.entries(VARIABLES).map(([key, value]) => ({ key, value })),
    item: CARPETAS.map((c) => ({ name: c.nombre, item: c.pasos.map(itemPostman) })),
  };
}

/** Ejecuta la lista contra un servidor real, imitando lo que haría Postman. */
async function probar(baseUrl) {
  const vars = { ...VARIABLES, baseUrl };
  const sustituir = (texto) => texto.replace(/\{\{(\w+)\}\}/g, (_, v) => vars[v] ?? '');
  let fallos = 0;
  for (const carpeta of CARPETAS) {
    console.log(carpeta.nombre);
    for (const p of carpeta.pasos) {
      const headers = {};
      if (p.cuerpo) headers['Content-Type'] = 'application/json';
      if (p.token) headers.Authorization = `Bearer ${vars[p.token]}`;
      if (p.clave) headers['Idempotency-Key'] = sustituir(p.clave);
      const r = await fetch(baseUrl + sustituir(p.ruta), { method: p.metodo, headers, body: p.cuerpo ? sustituir(JSON.stringify(p.cuerpo)) : undefined });
      const json = await r.json().catch(() => null);
      const pm = { collectionVariables: { get: (k) => vars[k] } }; // usado por las expresiones de prueba
      for (const [variable, expresion] of Object.entries(p.guarda ?? {})) vars[variable] = String(new Function('json', `return ${expresion}`)(json));
      const extra = p.prueba ? new Function('json', 'pm', `return ${p.prueba[1]}`)(json, pm) : true;
      const ok = r.status === p.espera && extra;
      if (!ok) fallos += 1;
      console.log(`  ${ok ? '✔' : '✖'} ${r.status} ${p.nombre}${ok ? '' : ` (esperado ${p.espera}${extra ? '' : `, falló: ${p.prueba[0]}`}) ${JSON.stringify(json).slice(0, 200)}`}`);
    }
  }
  console.log(fallos ? `\n✖ ${fallos} paso(s) fallaron` : '\n✔ Todos los pasos responden lo esperado');
  process.exitCode = fallos ? 1 : 0;
}

const i = process.argv.indexOf('--probar');
if (i !== -1) {
  await probar(process.argv[i + 1] || 'http://localhost:3000/api');
} else {
  const destino = path.join(AQUI, 'DEVORA.postman_collection.json');
  fs.writeFileSync(destino, `${JSON.stringify(coleccion(), null, 2)}\n`);
  console.log(`Colección escrita en ${destino} (${CARPETAS.reduce((n, c) => n + c.pasos.length, 0)} solicitudes).`);
}
