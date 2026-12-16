import test from 'node:test';
import assert from 'node:assert/strict';
test('Configuracion prioriza la URL explicita del backend',async t=>{const d=Object.getOwnPropertyDescriptor(globalThis,'window');t.after(()=>d?Object.defineProperty(globalThis,'window',d):delete globalThis.window);Object.defineProperty(globalThis,'window',{value:{DEVORA_API_BASE_URL:'https://devora.example/api',location:{hostname:'devora.local'}},configurable:true,writable:true});const {config}=await import('../codigo/configuracion/Configuracion.js');assert.equal(config.baseUrl,'https://devora.example/api');});
