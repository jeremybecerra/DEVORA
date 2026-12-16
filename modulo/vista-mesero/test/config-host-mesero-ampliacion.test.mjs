import test from 'node:test';
import assert from 'node:assert/strict';
test('Configuracion usa hostname del navegador',async t=>{const d=Object.getOwnPropertyDescriptor(globalThis,'window');t.after(()=>d?Object.defineProperty(globalThis,'window',d):delete globalThis.window);Object.defineProperty(globalThis,'window',{value:{location:{hostname:'devora.local'}},configurable:true,writable:true});const {config}=await import('../codigo/configuracion/Configuracion.js');assert.equal(config.baseUrl,'http://devora.local:3001/api');});
