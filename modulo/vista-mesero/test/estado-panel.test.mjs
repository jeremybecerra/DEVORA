import test from "node:test";
import assert from "node:assert/strict";

import {
    EstadoPanel
} from "../codigo/dominio/modelos/EstadoPanel.js";


function crearEstado() {

    return {

        usuario: {
            nombre: "Mesero Piloto A",
            meseroId: 1001
        },

        mesas: [

            {
                sesionId: 1,
                mesaId: "05",
                personas: 3,
                totalMesa: 286
            }

        ],

        platos: [],

        cuentas: {},

        seccion: "mesas",

        sesionSeleccionada: null,

        ocupado: false

    };

}


test("detecta la primera carga del panel", () => {

    const panel = new EstadoPanel();

    assert.equal(
        panel.detectarCambios(crearEstado()),
        true
    );

});


test("evita reconstruir un panel sin cambios", () => {

    const panel = new EstadoPanel();

    panel.detectarCambios(crearEstado());

    assert.equal(
        panel.detectarCambios(crearEstado()),
        false
    );

});


test("detecta cambios en las mesas asignadas", () => {

    const panel = new EstadoPanel();

    const estado = crearEstado();

    panel.detectarCambios(estado);

    estado.mesas.push({

        sesionId: 2,
        mesaId: "06",
        personas: 2,
        totalMesa: 100

    });

    assert.equal(
        panel.detectarCambios(estado),
        true
    );

});


test("detecta cambios en el consumo de una mesa", () => {

    const panel = new EstadoPanel();

    const estado = crearEstado();

    panel.detectarCambios(estado);

    estado.mesas[0].totalMesa = 350;

    assert.equal(
        panel.detectarCambios(estado),
        true
    );

});


test("detecta nuevos platos listos", () => {

    const panel = new EstadoPanel();

    const estado = crearEstado();

    panel.detectarCambios(estado);

    estado.platos.push({

        detalleId: 10,
        estado: "listo"

    });

    assert.equal(
        panel.detectarCambios(estado),
        true
    );

});


test("detecta cambios de navegación", () => {

    const panel = new EstadoPanel();

    const estado = crearEstado();

    panel.detectarCambios(estado);

    estado.seccion = "entregas";

    assert.equal(
        panel.detectarCambios(estado),
        true
    );

});


test("detecta cambios en las cuentas individuales", () => {

    const panel = new EstadoPanel();

    const estado = crearEstado();

    panel.detectarCambios(estado);

    estado.cuentas["25"] = {

        total: 68,

        modalidadPago: "efectivo"

    };

    assert.equal(
        panel.detectarCambios(estado),
        true
    );

});


test("detecta el inicio de una operación", () => {

    const panel = new EstadoPanel();

    const estado = crearEstado();

    panel.detectarCambios(estado);

    estado.ocupado = true;

    assert.equal(
        panel.detectarCambios(estado),
        true
    );

});


test("permite reiniciar el estado al cerrar sesión", () => {

    const panel = new EstadoPanel();

    const estado = crearEstado();

    panel.detectarCambios(estado);

    panel.reiniciar();

    assert.equal(
        panel.detectarCambios(estado),
        true
    );

});