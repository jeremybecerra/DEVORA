import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Ensayo de los cuatro roles. No cambia .env ni ejecuta migraciones.
const raiz = fileURLToPath(new URL('../', import.meta.url));
const backend = path.join(raiz, 'backend');
const mesero = path.join(raiz, 'modulo', 'vista-mesero');
const hijos = [];
let cerrando = false;
function cerrar(codigo = 0) {
    if (cerrando) return;
    cerrando = true;
    process.exitCode = codigo;
    for (const hijo of hijos) {
        if (hijo.exitCode === null && hijo.signalCode === null) hijo.kill();
    }
}
async function comprobarPuerto(puerto) {
    await new Promise((resolve, reject) => {
        const servidor = createServer();
        servidor.once('error', () => reject(new Error(`Puerto ${puerto} ocupado. Detén el servidor anterior.`)));
        servidor.listen(puerto, () => servidor.close(error => error ? reject(error) : resolve()));
    });
}
function iniciar(carpeta, archivo, variables) {
    const hijo = spawn(process.execPath, [archivo], { cwd: carpeta, env: { ...process.env, ...variables }, stdio: 'inherit' });
    hijos.push(hijo);
    hijo.once('error', error => { console.error(error.message); cerrar(1); });
    hijo.once('exit', (codigo, senal) => {
        if (!cerrando) { console.error(`${archivo} terminó (${codigo ?? senal}).`); cerrar(1); }
    });
}
process.on('SIGINT', () => cerrar());
process.on('SIGTERM', () => cerrar());
try {
    for (const archivo of [path.join(backend, 'node_modules', 'express', 'package.json'), path.join(backend, 'src', 'server.js'), path.join(mesero, 'dev-server.mjs')]) {
        if (!existsSync(archivo)) throw new Error(`Falta ${archivo}. Comprueba la integración y ejecuta npm.cmd ci en backend.`);
    }
    await comprobarPuerto(3001);
    await comprobarPuerto(4175);
    if (!cerrando) {
        iniciar(backend, 'src/server.js', {
            NODE_ENV: 'development', DATA_SOURCE: 'memory', PORT: '3001',
            AUTH_REQUERIDA: 'true', FRONTEND_DIR: '../frontend-comensal/comensal',
            PANEL_DIR: '../panel-restaurante', CORS_ORIGINS: '*'
        });
        iniciar(mesero, 'dev-server.mjs', { PORT: '4175' });
        console.log('\nEnsayo en memoria, solo red privada. Los datos se pierden al reiniciar.');
        console.log('Comensal: http://localhost:3001/?mesa=05');
        console.log('Admin:    http://localhost:3001/panel/');
        console.log('Cocina:   http://localhost:3001/panel/cocina/');
        console.log('Mesero:   http://localhost:4175/');
        console.log('Ctrl+C detiene ambos procesos.');
    }
} catch (error) { console.error(error.message); cerrar(1); }
