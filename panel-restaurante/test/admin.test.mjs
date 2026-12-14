import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSesion, prepararAcceso } from '../js/sesion.js';
import { crearApiAdmin } from '../js/admin-api.js';
import { resumirMesas, iniciarAdmin, etiquetaEstado } from '../js/admin.js';
const respuesta = (datos, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => datos });
const mesas = [
    {mesaId:'05',nombre:'Mesa 05',estadoMesa:'abierta',capacidad:4,sesion:{id:7,estado:'formando',personas:1},mesero:null,pedidosActivos:1},
    {mesaId:'06',nombre:'Mesa 06',estadoMesa:'abierta',capacidad:4,sesion:{id:8,estado:'completa',personas:4},mesero:null,pedidosActivos:2},
    {mesaId:'07',nombre:'Mesa 07',estadoMesa:'abierta',capacidad:4,sesion:null,mesero:null,pedidosActivos:0}
];
const meseros = [{id:1001,nombre:'A',activo:true,mesasActivas:1},{id:1002,nombre:'B',activo:true,mesasActivas:0},{id:1003,nombre:'C',activo:false,mesasActivas:0}];

test('sesion valida rol y adjunta Bearer sin perder cabeceras', async () => {
    const llamadas=[];
    const sesion=crearSesion(['admin'], async (url,op) => { llamadas.push({url,op}); return respuesta({token:'token-prueba',rol:'admin'}); });
    await assert.rejects(sesion.solicitar('/api/pedidos'), /Inicia/);
    await sesion.iniciar('admin','clave-demo');
    await sesion.solicitar('/api/pedidos',{method:'PATCH',headers:{'Content-Type':'application/json'}});
    assert.equal(llamadas[0].url,'/api/auth/login');
    assert.deepEqual(JSON.parse(llamadas[0].op.body),{usuario:'admin',clave:'clave-demo'});
    assert.equal(llamadas[1].op.headers.Authorization,'Bearer token-prueba');
    assert.equal(llamadas[1].op.headers['Content-Type'],'application/json');
    sesion.cerrar(); await assert.rejects(sesion.solicitar('/api/pedidos'));
});
test('sesion rechaza cuenta de otro rol y credenciales invalidas', async () => {
    const otra=crearSesion(['admin'],async()=>respuesta({rol:'mesero',token:'otro'}));
    await assert.rejects(otra.iniciar('x','x'),/acceso/);
    await assert.rejects(otra.solicitar('/api/pedidos'));
    const invalida=crearSesion(['admin'],async()=>respuesta({},401));
    await assert.rejects(invalida.iniciar('x','x'),/401/);
});
test('sesion elimina token al recibir 401 y notifica expiracion', async () => {
    let expirada=0;
    const sesion=crearSesion(['cocina','admin'],async url=>url.endsWith('login')?respuesta({rol:'cocina',token:'t'}):respuesta({},401),()=>expirada++);
    await sesion.iniciar('x','x'); await sesion.solicitar('/api/cocina/cola');
    assert.equal(expirada,1); await assert.rejects(sesion.solicitar('/api/cocina/cola'));
});
test('API administrativa respeta rutas, metodos y cuerpos', async () => {
    const llamadas=[];
    const api=crearApiAdmin(async(url,op)=>{llamadas.push([url,op.method,op.body&&JSON.parse(op.body)]);return respuesta([]);});
    await api.obtenerMesas(); await api.obtenerMeseros(); await api.obtenerHistorial(7); await api.completar(7); await api.reasignar(7,1002,'Cambio'); await api.cerrar(7); await api.cancelar(31);
    assert.deepEqual(llamadas,[['/api/admin/mesas','GET',undefined],['/api/admin/meseros','GET',undefined],['/api/sesiones/7/asignaciones','GET',undefined],['/api/sesiones/7/completar','PATCH',undefined],['/api/sesiones/7/mesero','PATCH',{meseroId:1002,motivo:'Cambio'}],['/api/sesiones/7/cerrar','PATCH',undefined],['/api/pedidos/31/estado','PATCH',{estado:'cancelado'}]]);
});
test('API muestra errores del servidor y rechaza listas invalidas', async () => {
    const api=crearApiAdmin(async()=>respuesta({codigo:'PEDIDOS_PENDIENTES',mensaje:'No se puede cerrar'},409));
    await assert.rejects(api.cerrar(7),/PEDIDOS_PENDIENTES/);
    await assert.rejects(crearApiAdmin(async()=>respuesta({})).obtenerMesas(),/lista/);
});
test('ocupacion se calcula por sesiones y no por pedidos', () => {
    assert.deepEqual(resumirMesas(mesas),{libres:1,ocupadas:2,completas:1,sinMesero:1});
    assert.deepEqual(resumirMesas([{...mesas[0],estadoMesa:'cerrada',sesion:null,pedidosActivos:9}]),{libres:0,ocupadas:0,completas:0,sinMesero:0});
});
function documentoPrueba(){
    function elemento(){return {children:[],value:'',textContent:'',disabled:false,eventos:{},replaceChildren(){this.children=[];},appendChild(hijo){this.children.push(hijo);},addEventListener(n,f){this.eventos[n]=f;}};}
    const ids={};
    return {ids,createElement:elemento,getElementById(id){return ids[id] ||= elemento();}};
}
test('panel completa, reasigna y muestra historial sin inventar cambios locales',async()=>{
    const d=documentoPrueba(), estado=structuredClone(mesas); let historial=[];
    const api={obtenerMesas:async()=>estado,obtenerMeseros:async()=>meseros,obtenerHistorial:async()=>historial,
        completar:async id=>{assert.equal(id,7);estado[0].sesion.estado='en_servicio';estado[0].mesero=meseros[0];},
        reasignar:async(id,motivoId,motivo)=>{assert.equal(id,7);assert.equal(motivoId,1002);assert.equal(motivo,'Turno');estado[0].mesero=meseros[1];historial=[{meseroNombre:'B',origen:'manual',motivo,estado:'activa',asignadaEn:'2026-12-13T20:00:00Z'}];}};
    const app=iniciarAdmin({documento:d,api,intervaloMs:0});await app.listo;
    assert.equal(d.ids['admin-ocupadas'].textContent,'2');
    assert.equal(d.ids.adminCompletar.disabled,true);
    d.ids.adminMesa.value='05';await d.ids.adminMesa.eventos.change();
    assert.equal(d.ids.adminCompletar.disabled,false);
    await d.ids.adminCompletar.eventos.click();
    assert.equal(d.ids.adminCompletar.disabled,true);
    d.ids.adminMesero.value='1002';d.ids.adminMotivo.value='Turno';d.ids.adminMotivo.eventos.input();
    assert.equal(d.ids.adminReasignar.disabled,false);
    await d.ids.adminReasignar.eventos.click();
    assert.equal(d.ids.adminHistorial.children[0].children[2].textContent,'Turno');
    assert.equal(d.ids.adminReasignar.disabled,true);
    app.detener();
});
test('panel bloquea acciones con datos no vigentes y recupera al actualizar', async()=>{
    const d=documentoPrueba();let error=false;
    const api={obtenerMesas:async()=>{if(error)throw new Error('Red');return mesas;},obtenerMeseros:async()=>meseros,obtenerHistorial:async()=>[],cerrar:async()=>{throw new Error('PEDIDOS_PENDIENTES');}};
    const app=iniciarAdmin({documento:d,api,intervaloMs:0,confirmar:()=>true});await app.listo;
    d.ids.adminMesa.value='05';await d.ids.adminMesa.eventos.change();
    await d.ids.adminCerrar.eventos.click();assert.match(d.ids.adminMensaje.textContent,/PEDIDOS_PENDIENTES/);assert.equal(d.ids.adminCerrar.disabled,true);
    error=true;await d.ids.adminActualizar.eventos.click();assert.equal(d.ids['admin-libres'].textContent,'—');
    error=false;await d.ids.adminActualizar.eventos.click();assert.equal(d.ids.adminCerrar.disabled,false);app.detener();
});


test('acceso mantiene oculto el contenido hasta validar la cuenta y detiene la vista al salir',async()=>{
    const d=documentoPrueba();let detenido=0,recargas=0,peticion;
    d.getElementById('contenido').hidden=true;
    prepararAcceso({roles:['admin'],documento:d,fetcher:async(url)=>url.endsWith('login')?respuesta({rol:'admin',token:'t',nombre:'Admin'}):respuesta([]),iniciarVista:async fetcher=>{peticion=fetcher;return ()=>detenido++;},recargar:()=>recargas++});
    d.ids.usuario.value='admin';d.ids.clave.value='demo';
    await d.ids.login.eventos.submit({preventDefault(){}});
    assert.equal(d.ids.contenido.hidden,false);assert.equal(d.ids.login.hidden,true);assert.equal(d.ids.clave.value,'');
    await peticion('/api/pedidos');d.ids.salir.eventos.click();assert.equal(detenido,1);assert.equal(recargas,1);await assert.rejects(peticion('/api/pedidos'));
});
test('acceso presenta error de login y oculta la vista si el servidor rechaza el token',async()=>{
    const d=documentoPrueba();let intento=0,detenido=0,peticion;
    d.getElementById('contenido').hidden=true;
    prepararAcceso({roles:['admin'],documento:d,fetcher:async(url)=>url.endsWith('login')?(++intento===1?respuesta({},401):respuesta({rol:'admin',token:'t'})):respuesta({},401),iniciarVista:async fetcher=>{peticion=fetcher;return ()=>detenido++;}});
    const e={preventDefault(){}};
    await d.ids.login.eventos.submit(e);assert.match(d.ids.mensajeLogin.textContent,/401/);assert.equal(d.ids.contenido.hidden,true);
    await d.ids.login.eventos.submit(e);assert.equal(d.ids.contenido.hidden,false);
    await peticion('/api/pedidos');assert.equal(d.ids.contenido.hidden,true);assert.equal(d.ids.entrar.disabled,true);assert.equal(detenido,1);
});
test('panel no conserva una seleccion cuando otra sesion ocupa la misma mesa',async()=>{
    const d=documentoPrueba();let estado=structuredClone(mesas);
    const api={obtenerMesas:async()=>structuredClone(estado),obtenerMeseros:async()=>meseros,obtenerHistorial:async()=>[]};
    const app=iniciarAdmin({documento:d,api,intervaloMs:0});await app.listo;
    d.ids.adminMesa.value='05';await d.ids.adminMesa.eventos.change();
    estado[0].sesion.id=99;await d.ids.adminActualizar.eventos.click();
    assert.equal(d.ids.adminMesa.value,'');assert.equal(d.ids.adminCompletar.disabled,true);app.detener();
});
test('panel solicita cancelacion solo con confirmacion y numero valido',async()=>{
    const d=documentoPrueba();let cancelado=0,confirmado=false;
    const api={obtenerMesas:async()=>mesas,obtenerMeseros:async()=>meseros,obtenerHistorial:async()=>[],cancelar:async id=>{cancelado=id;}};
    const app=iniciarAdmin({documento:d,api,intervaloMs:0,confirmar:()=>confirmado});await app.listo;
    d.ids.adminPedido.value='31';d.ids.adminPedido.eventos.input();await d.ids.adminCancelar.eventos.click();assert.equal(cancelado,0);
    confirmado=true;await d.ids.adminCancelar.eventos.click();assert.equal(cancelado,31);app.detener();
});

test('etiquetas administrativas traducen estados sin cambiar el contrato', () => {
    assert.equal(etiquetaEstado('en_servicio'), 'En servicio');
    assert.equal(etiquetaEstado('formando'), 'Formando grupo');
    assert.equal(etiquetaEstado('completa'), 'Completa');
    assert.equal(etiquetaEstado('cerrada'), 'Cerrada');
    assert.equal(etiquetaEstado('automatica'), 'Automática');
    assert.equal(etiquetaEstado('manual'), 'Manual');
    assert.equal(etiquetaEstado('activa'), 'Activa');
    assert.equal(etiquetaEstado('finalizada'), 'Finalizada');
    assert.equal(etiquetaEstado('nuevo'), 'nuevo');
    assert.equal(etiquetaEstado(null), '—');
});
