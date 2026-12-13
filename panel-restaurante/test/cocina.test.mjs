import test from "node:test";
import assert from "node:assert/strict";
import { prepararCola, agruparPlatos, minutosEspera, siguienteEstado } from "../cocina/js/cola.js";
import { crearApiDemo } from "../cocina/js/demo.js";
import { crearApiCocina } from "../cocina/js/api.js";
import { iniciarCocina } from "../cocina/js/app.js";

const primera = { detalleId: 1, pedidoId: 1, mesaId: "05", productoId: 1, nombre: "Silpancho", cantidad: 2, estado: "pendiente", fecha: "2026-12-13T01:40:00Z" };
const segunda = { ...primera, detalleId: 2, pedidoId: 2, mesaId: "06", cantidad: 1, fecha: "2026-12-13T01:45:00Z" };

function elemento() {
    return {
        children: [], eventos: {}, textContent: "", disabled: false,
        appendChild(hijo) { this.children.push(hijo); },
        replaceChildren() { this.children = []; },
        addEventListener(evento, accion) { this.eventos[evento] = accion; }
    };
}

function documentoPrueba() {
    const ids = {};
    for (const id of ["mensaje", "actualizar", "pendiente", "en_preparacion", "listo", "cantidad-pendiente", "cantidad-en_preparacion", "cantidad-listo"]) ids[id] = elemento();
    return { ids, getElementById: id => ids[id], createElement: elemento };
}

function primerBoton(documento, estado) {
    const tarjeta = documento.ids[estado].children[0];
    return tarjeta.children[1].children[3];
}

test("cocina ordena, elimina duplicados y agrupa por plato conservando detalles", () => {
    const cola = prepararCola([segunda, primera, primera]);
    assert.deepEqual(cola.map(l => l.detalleId), [1, 2]);
    const grupos = agruparPlatos(cola, "pendiente");
    assert.equal(grupos.length, 1);
    assert.equal(grupos[0].cantidad, 3);
    assert.deepEqual(grupos[0].lineas.map(l => l.mesaId), ["05", "06"]);
    assert.equal(agruparPlatos(cola, "listo").length, 0);
});

test("cocina rechaza formatos y detalles invalidos", () => {
    assert.throws(() => prepararCola(null));
    for (const cambio of [{ estado: "entregado" }, { detalleId: "" }, { cantidad: 0 }, { fecha: "incorrecta" }, { nombre: "" }]) {
        assert.throws(() => prepararCola([{ ...primera, ...cambio }]));
    }
});

test("cocina calcula espera y solo permite transiciones consecutivas", () => {
    assert.equal(minutosEspera(primera.fecha, Date.parse("2026-12-13T01:47:00Z")), 7);
    assert.equal(minutosEspera(segunda.fecha, Date.parse(primera.fecha)), 0);
    assert.equal(siguienteEstado("pendiente"), "en_preparacion");
    assert.equal(siguienteEstado("en_preparacion"), "listo");
    assert.equal(siguienteEstado("listo"), null);
});

test("demo cambia solo el detalle seleccionado y rechaza saltos", async () => {
    const api = crearApiDemo();
    await assert.rejects(api.cambiarEstado(1, "listo"));
    await assert.rejects(api.cambiarEstado(999, "listo"));
    await api.cambiarEstado(1, "en_preparacion");
    await api.cambiarEstado(1, "listo");
    const cola = await api.obtenerCola();
    assert.equal(cola.find(l => l.detalleId === 1).estado, "listo");
    assert.equal(cola.find(l => l.detalleId === 2).estado, "pendiente");
});

test("adaptador HTTP consulta y modifica el detalle segun contrato provisional", async () => {
    const llamadas = [];
    const api = crearApiCocina(async (url, opciones) => {
        llamadas.push({ url, opciones });
        return { ok: true, json: async () => [primera] };
    });
    assert.deepEqual(await api.obtenerCola(), [primera]);
    await api.cambiarEstado(1, "en_preparacion");
    assert.equal(llamadas[0].url, "/api/cocina/cola");
    assert.equal(llamadas[1].url, "/api/cocina/detalles/1/estado");
    assert.equal(llamadas[1].opciones.method, "PATCH");
    assert.deepEqual(JSON.parse(llamadas[1].opciones.body), { estado: "en_preparacion" });
    const error = crearApiCocina(async () => ({ ok: false, status: 403 }));
    await assert.rejects(error.obtenerCola(), /403/);
});

test("interfaz de cocina mueve un detalle entre columnas sin perder otro", async () => {
    const documento = documentoPrueba();
    const api = crearApiDemo();
    const detener = await iniciarCocina({ documento, api });
    assert.equal(documento.ids["cantidad-pendiente"].textContent, "3");
    await primerBoton(documento, "pendiente").eventos.click();
    assert.equal(documento.ids["cantidad-pendiente"].textContent, "1");
    assert.equal(documento.ids["cantidad-en_preparacion"].textContent, "4");
    await primerBoton(documento, "en_preparacion").eventos.click();
    assert.equal(documento.ids["cantidad-listo"].textContent, "3");
    assert.match(documento.ids.mensaje.textContent, /confirmado/);
    detener();
});

test("fallo al cambiar estado no muestra exito y bloquea cambios hasta refrescar", async () => {
    const documento = documentoPrueba();
    const api = { obtenerCola: async () => [primera], cambiarEstado: async () => { throw new Error("Red"); } };
    const detener = await iniciarCocina({ documento, api });
    const boton = primerBoton(documento, "pendiente");
    await boton.eventos.click();
    assert.match(documento.ids.mensaje.textContent, /No se pudo confirmar/);
    assert.equal(boton.disabled, true);
    assert.equal(documento.ids["cantidad-pendiente"].textContent, "2");
    await documento.ids.actualizar.eventos.click();
    assert.equal(primerBoton(documento, "pendiente").disabled, false);
    detener();
});

test("si falla la consulta no se habilitan acciones y se puede recuperar", async () => {
    const documento = documentoPrueba();
    let falla = true;
    const api = { obtenerCola: async () => { if (falla) throw new Error("Red"); return [primera]; } };
    const detener = await iniciarCocina({ documento, api });
    assert.match(documento.ids.mensaje.textContent, /Datos no vigentes/);
    falla = false;
    await documento.ids.actualizar.eventos.click();
    assert.equal(documento.ids["cantidad-pendiente"].textContent, "2");
    detener();
});

test("actualizacion periodica de cocina reemplaza la cola sin duplicados", async () => {
    const documento = documentoPrueba();
    let llamadas = 0;
    const api = { obtenerCola: async () => { llamadas++; return [primera, primera]; } };
    const detener = await iniciarCocina({ documento, api, intervaloMs: 5 });
    try {
        await new Promise(resolve => setTimeout(resolve, 25));
        assert.ok(llamadas > 1);
        assert.equal(documento.ids["cantidad-pendiente"].textContent, "2");
        assert.equal(documento.ids.pendiente.children.length, 1);
    } finally { detener(); }
});
