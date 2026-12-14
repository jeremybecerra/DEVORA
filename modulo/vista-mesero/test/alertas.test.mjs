import test from "node:test";

import assert from "node:assert/strict";

import {
    GestorAlertas
} from "../codigo/dominio/modelos/GestorAlertas.js";

const plato = (id, estado = "listo") => ({

    detalleId: id,
    nombre: "Silpancho",
    cantidad: 2,
    mesaId: "05",
    comensalNombre: "Alejandra",
    estado

});

test("no notifica platos existentes al iniciar sesión", () => {

    const gestor = new GestorAlertas();

    assert.deepEqual(
        gestor.detectar([plato(1)]),
        []
    );

});

test("detecta un nuevo plato listo", () => {

    const gestor = new GestorAlertas();

    gestor.detectar([]);

    assert.deepEqual(
        gestor.detectar([plato(1)]),
        [plato(1)]
    );

});

test("no repite una alerta en cada actualización", () => {

    const gestor = new GestorAlertas();

    gestor.detectar([]);

    gestor.detectar([plato(1)]);

    assert.deepEqual(
        gestor.detectar([plato(1)]),
        []
    );

});

test("no genera alertas de platos recogidos", () => {

    const gestor = new GestorAlertas();

    gestor.detectar([]);

    assert.deepEqual(
        gestor.detectar([
            plato(1, "recogido")
        ]),
        []
    );

});

test("no genera alertas de platos en preparación", () => {

    const gestor = new GestorAlertas();

    gestor.detectar([]);

    assert.deepEqual(
        gestor.detectar([
            plato(1, "en_preparacion")
        ]),
        []
    );

});

test("detecta varios platos nuevos simultáneamente", () => {

    const gestor = new GestorAlertas();

    gestor.detectar([]);

    assert.deepEqual(
        gestor.detectar([
            plato(1),
            plato(2),
            plato(3)
        ]),
        [
            plato(1),
            plato(2),
            plato(3)
        ]
    );

});

test("notifica únicamente los platos nuevos", () => {

    const gestor = new GestorAlertas();

    gestor.detectar([plato(1)]);

    assert.deepEqual(
        gestor.detectar([
            plato(1),
            plato(2)
        ]),
        [plato(2)]
    );

});

test("reinicia el historial al cerrar sesión", () => {

    const gestor = new GestorAlertas();

    gestor.detectar([]);

    gestor.detectar([plato(1)]);

    gestor.reiniciar();

    assert.deepEqual(
        gestor.detectar([plato(2)]),
        []
    );

});