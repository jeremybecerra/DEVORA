import test from "node:test";

import assert from "node:assert/strict";

import {
    SeguimientoPedidos
} from "../comensal/codigo/dominio/modelos/SeguimientoPedidos.js";


function crearCuenta(estado = "pendiente") {

    return {

        total: 68,

        modalidadPago: "sin_definir",

        pagoDemoEstado: "pendiente",

        pedidos: [

            {

                id: 1,

                estado,

                total: 68,

                detalles: [

                    {

                        detalleId: 10,

                        productoId: 1,

                        cantidad: 2,

                        estado,

                        subtotal: 68

                    }

                ]

            }

        ]

    };

}


test("registra el estado inicial de la cuenta", () => {

    const seguimiento = new SeguimientoPedidos();

    assert.equal(

        seguimiento.detectarCambios(crearCuenta()),

        true

    );

});


test("no detecta cambios si la cuenta sigue igual", () => {

    const seguimiento = new SeguimientoPedidos();

    seguimiento.detectarCambios(crearCuenta());

    assert.equal(

        seguimiento.detectarCambios(crearCuenta()),

        false

    );

});


test("detecta cuando un plato entra en preparación", () => {

    const seguimiento = new SeguimientoPedidos();

    seguimiento.detectarCambios(
        crearCuenta("pendiente")
    );

    assert.equal(

        seguimiento.detectarCambios(
            crearCuenta("en_preparacion")
        ),

        true

    );

});


test("detecta cuando cocina termina un plato", () => {

    const seguimiento = new SeguimientoPedidos();

    seguimiento.detectarCambios(
        crearCuenta("en_preparacion")
    );

    assert.equal(

        seguimiento.detectarCambios(
            crearCuenta("listo")
        ),

        true

    );

});


test("detecta cuando el mesero entrega un plato", () => {

    const seguimiento = new SeguimientoPedidos();

    seguimiento.detectarCambios(
        crearCuenta("recogido")
    );

    assert.equal(

        seguimiento.detectarCambios(
            crearCuenta("entregado")
        ),

        true

    );

});


test("detecta cambios en el consumo acumulado", () => {

    const seguimiento = new SeguimientoPedidos();

    const cuenta = crearCuenta();

    seguimiento.detectarCambios(cuenta);

    cuenta.total = 102;

    cuenta.pedidos[0].total = 102;

    cuenta.pedidos[0].detalles[0].cantidad = 3;

    cuenta.pedidos[0].detalles[0].subtotal = 102;

    assert.equal(

        seguimiento.detectarCambios(cuenta),

        true

    );

});


test("detecta cambios en la modalidad de pago", () => {

    const seguimiento = new SeguimientoPedidos();

    const cuenta = crearCuenta();

    seguimiento.detectarCambios(cuenta);

    cuenta.modalidadPago = "efectivo";

    assert.equal(

        seguimiento.detectarCambios(cuenta),

        true

    );

});


test("permite reiniciar el seguimiento de pedidos", () => {

    const seguimiento = new SeguimientoPedidos();

    seguimiento.detectarCambios(crearCuenta());

    seguimiento.reiniciar();

    assert.equal(

        seguimiento.detectarCambios(crearCuenta()),

        true

    );

});