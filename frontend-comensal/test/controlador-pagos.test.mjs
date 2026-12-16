import test from "node:test";
import assert from "node:assert/strict";

import { ControladorPagos } from "../comensal/codigo/presentacion/controladores/ControladorPagos.js";
import { CalculadoraCuenta } from "../comensal/codigo/dominio/modelos/CalculadoraCuenta.js";

function crearEntorno() {
  const controlador = new ControladorPagos();
  const llamadas = [];

  const pedido = {
    id: 15,
    total: 52,
    detalles: []
  };

  Object.assign(controlador, {
    table: { nombre: "Mesa 05" },

    guest: {
      id: 10,
      nombre: "Alejandra",
      modalidadPago: "sin_definir"
    },

    order: pedido,
    payment: null,
    busy: false,

    checkout: new CalculadoraCuenta(52),

    cuentaIndividual: {
      total: 52,
      modalidadPago: "sin_definir"
    },

    api: {
      async actualizarModalidadPago(id, modalidadPago) {
        llamadas.push(["actualizarModalidadPago", id, modalidadPago]);
        return { modalidadPago };
      }
    },

    view: {
      payment(...args) {
        llamadas.push(["payment", ...args]);
      },

      pending(...args) {
        llamadas.push(["pending", ...args]);
      }
    },

    pedidoParaVista() {
      return pedido;
    },

    async obtenerCuentaIndividual() {
      llamadas.push(["obtenerCuentaIndividual"]);
    },

    async refreshOrder() {
      llamadas.push(["refreshOrder"]);
    },

    saveSession() {
      llamadas.push(["saveSession"]);
    },

    status(...args) {
      llamadas.push(["status", ...args]);
    }
  });

  return { controlador, llamadas };
}

// PRUEBA 01

test("Abre el pago con el total de la cuenta individual", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.openPayment();

  assert.equal(controlador.checkout.total(), 52);
  assert.ok(llamadas.some(x => x[0] === "payment"));
  assert.ok(llamadas.some(x => x[0] === "obtenerCuentaIndividual"));
  assert.equal(controlador.busy, false);
});

// PRUEBA 02

test("Recupera la modalidad de efectivo seleccionada anteriormente", async () => {
  const { controlador } = crearEntorno();

  controlador.guest.modalidadPago = "efectivo";

  await controlador.openPayment();

  assert.equal(controlador.checkout.method, "efectivo");
});

// PRUEBA 03

test("Recupera la modalidad QR seleccionada anteriormente", async () => {
  const { controlador } = crearEntorno();

  controlador.guest.modalidadPago = "qr_simulado";

  await controlador.openPayment();

  assert.equal(controlador.checkout.method, "qr");
});

// PRUEBA 04

test("No abre el pago si no existe un pedido confirmado", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.order = null;

  await controlador.openPayment();

  assert.equal(llamadas.length, 0);
});

// PRUEBA 05

test("No abre el pago durante otra operación", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.busy = true;

  await controlador.openPayment();

  assert.equal(llamadas.length, 0);
});

// PRUEBA 06

test("Informa cuando no puede recuperar la cuenta individual", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.obtenerCuentaIndividual = async () => {
    throw new Error("Sin conexión");
  };

  await controlador.openPayment();

  assert.ok(llamadas.some(
    x => x[0] === "status" &&
    x[1] === "Sin conexión" &&
    x[2] === true
  ));

  assert.equal(controlador.busy, false);
});

// PRUEBA 07

test("Registra la modalidad QR simulada sin realizar un cobro", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout.setMethod("qr");

  await controlador.requestPayment();

  assert.ok(llamadas.some(
    x => x[0] === "actualizarModalidadPago" &&
    x[1] === 10 &&
    x[2] === "qr_simulado"
  ));

  assert.equal(controlador.guest.modalidadPago, "qr_simulado");
  assert.equal(controlador.cuentaIndividual.modalidadPago, "qr_simulado");
  assert.equal(controlador.payment, null);
  assert.equal(controlador.busy, false);
  assert.ok(llamadas.some(x => x[0] === "saveSession"));
});

// PRUEBA 08

test("Registra correctamente la modalidad de efectivo", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout.setMethod("efectivo");

  await controlador.requestPayment();

  assert.ok(llamadas.some(
    x => x[0] === "actualizarModalidadPago" &&
    x[2] === "efectivo"
  ));

  assert.equal(controlador.guest.modalidadPago, "efectivo");
  assert.equal(controlador.cuentaIndividual.modalidadPago, "efectivo");
});

// PRUEBA 09

test("No registra una modalidad sin un comensal identificado", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.guest = null;
  controlador.checkout.setMethod("qr");

  await controlador.requestPayment();

  assert.equal(llamadas.length, 0);
});

// PRUEBA 10

test("No registra una modalidad si el pedido no existe", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.order = null;
  controlador.checkout.setMethod("qr");

  await controlador.requestPayment();

  assert.equal(llamadas.length, 0);
});

// PRUEBA 11

test("No permite registrar el pago sin seleccionar un método", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout.method = null;

  await controlador.requestPayment();

  assert.equal(llamadas.length, 0);
});

// PRUEBA 12

test("No permite registrar una modalidad con propina inválida", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout.setMethod("qr");
  controlador.checkout.setTip("incorrecto");

  assert.ok(controlador.checkout.error);

  await controlador.requestPayment();

  assert.equal(llamadas.length, 0);
});

// PRUEBA 13

test("Evita solicitudes de pago simultáneas", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout.setMethod("qr");
  controlador.busy = true;

  await controlador.requestPayment();

  assert.equal(llamadas.length, 0);
});

// PRUEBA 14

test("Rechaza una modalidad que el servidor no confirmó", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout.setMethod("qr");

  controlador.api.actualizarModalidadPago = async () => ({
    modalidadPago: "efectivo"
  });

  await controlador.requestPayment();

  assert.equal(controlador.guest.modalidadPago, "sin_definir");

  assert.ok(llamadas.some(
    x => x[0] === "payment" &&
    String(x[4]).includes("no confirmó")
  ));

  assert.equal(controlador.busy, false);
});

// PRUEBA 15

test("Un fallo de conexión permite intentar nuevamente la modalidad", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout.setMethod("qr");

  controlador.api.actualizarModalidadPago = async () => {
    throw new Error("Servidor no disponible");
  };

  await controlador.requestPayment();

  assert.ok(llamadas.some(
    x => x[0] === "payment" &&
    x[4] === "Servidor no disponible"
  ));

  assert.equal(controlador.busy, false);
  assert.equal(controlador.guest.modalidadPago, "sin_definir");
});

// PRUEBA 16

test("Consultar el pago integrado recupera el estado del servidor", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.checkPayment();

  assert.ok(llamadas.some(x => x[0] === "refreshOrder"));
});

// PRUEBA 17

test("El modo integrado no programa confirmaciones automáticas de pago", () => {
  const { controlador } = crearEntorno();

  controlador.payment = {
    id: 1,
    metodo: "qr",
    estado: "pendiente_pago"
  };

  controlador.programarConfirmacionDemo();

  assert.equal(controlador.temporizadorPago, undefined);
});

// PRUEBA 18

test("El modo integrado no elimina la sesión por un pago simulado", () => {
  const { controlador } = crearEntorno();

  controlador.payment = {
    id: 1,
    estado: "pagado",
    metodo: "qr"
  };

  controlador.finishPayment();

  assert.equal(controlador.guest.id, 10);
  assert.equal(controlador.order.id, 15);
});

// PRUEBA 19

test("La modalidad puede registrarse sin una cuenta acumulada cargada", async () => {
  const { controlador } = crearEntorno();

  controlador.cuentaIndividual = null;
  controlador.checkout.setMethod("efectivo");

  await controlador.requestPayment();

  assert.equal(controlador.guest.modalidadPago, "efectivo");
  assert.equal(controlador.busy, false);
});