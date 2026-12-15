import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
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
    // El modo persistente requiere una decisión explícita; el comando anterior sigue en memoria.
    const argumentos = process.argv.slice(2);
    if (argumentos.length > 1 || (argumentos.length === 1 && argumentos[0] !== '--mysql')) {
        throw new Error('Uso: node scripts/iniciar-piloto.mjs [--mysql]');
    }
    const fuenteDatos = argumentos[0] === '--mysql' ? 'mysql' : 'memory';
    let origenesCors = '*'; // Solo el ensayo en memoria conserva el modo abierto.
    if (fuenteDatos === 'mysql') {
        const archivoEnv = path.join(backend, '.env');
        const configuracion = {
            ...(existsSync(archivoEnv) ? parseEnv(readFileSync(archivoEnv, 'utf8')) : {}),
            ...process.env
        };
        // Este lanzador es solo para el piloto, nunca para la base anterior o las pruebas.
        if (configuracion.DB_NAME !== 'devora_piloto') {
            throw new Error('El piloto MySQL exige DB_NAME=devora_piloto. Revisa backend/.env y las variables de la terminal.');
        }
        if (!configuracion.DB_USER || configuracion.DB_USER.toLowerCase() === 'root') {
            throw new Error('Configura DB_USER con el usuario de aplicación del piloto (no root).');
        }
        // En MySQL se permiten exclusivamente los orígenes configurados para el piloto.
        const origenes = (configuracion.CORS_ORIGINS || '').split(',').map(origen => origen.trim()).filter(Boolean);
        if (!origenes.length || origenes.includes('*')) {
            throw new Error('Configura CORS_ORIGINS con orígenes explícitos del piloto, sin *. Ejemplo: http://localhost:3001,http://localhost:4175');
        }
        for (const origen of origenes) {
            let url;
            try { url = new URL(origen); } catch { throw new Error('CORS_ORIGINS contiene un origen inválido.'); }
            if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origen) {
                throw new Error('CORS_ORIGINS debe contener orígenes HTTP(S) sin rutas ni barra final.');
            }
        }
        origenesCors = origenes.join(',');
        if (!configuracion.AUTH_SECRETO) {
            console.warn('Aviso: sin AUTH_SECRETO fijo se invalidarán los tokens al reiniciar; los datos MySQL permanecen si el backend los guarda correctamente.');
        }
    }
    for (const archivo of [path.join(backend, 'node_modules', 'express', 'package.json'), path.join(backend, 'src', 'server.js'), path.join(mesero, 'dev-server.mjs')]) {
        if (!existsSync(archivo)) throw new Error(`Falta ${archivo}. Comprueba la integración y ejecuta npm.cmd ci en backend.`);
    }
    await comprobarPuerto(3001);
    await comprobarPuerto(4175);
    if (!cerrando) {
        iniciar(backend, 'src/server.js', {
            NODE_ENV: 'development', DATA_SOURCE: fuenteDatos, PORT: '3001',
            AUTH_REQUERIDA: 'true', FRONTEND_DIR: '../frontend-comensal/comensal',
            PANEL_DIR: '../panel-restaurante', CORS_ORIGINS: origenesCors
        });
        iniciar(mesero, 'dev-server.mjs', { PORT: '4175' });
        console.log(fuenteDatos === 'mysql'
            ? '\nPiloto MySQL (devora_piloto), solo red privada. Espera el mensaje de arranque del backend.'
            : '\nEnsayo en memoria, solo red privada. Los datos se pierden al reiniciar.');
        console.log('Comensal: http://localhost:3001/?mesa=05');
        console.log('Admin:    http://localhost:3001/panel/');
        console.log('Cocina:   http://localhost:3001/panel/cocina/');
        console.log('Mesero:   http://localhost:4175/');
        console.log('Ctrl+C detiene ambos procesos.');
    }
} catch (error) { console.error(error.message); cerrar(1); }
