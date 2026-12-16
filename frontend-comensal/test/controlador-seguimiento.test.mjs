import test from "node:test";
import assert from "node:assert/strict";

import { ControladorSeguimiento } from "../comensal/codigo/presentacion/controladores/ControladorSeguimiento.js";

function crearEntorno() {
  const controlador = new ControladorSeguimiento();

  const registro = {
    consultas: 0,
    renderizados: 0,
    cambios: true,
    reinicios: 0,
    enRecibo: true
  };

  Object.assign(controlador, {
    guest: { id: 10, nombre: "Alejandra" },
    order: { id: 15, total: 52 },
    table: { nombre: "Mesa 05" },

    busy: false,
    consultandoSeguimiento: false,

    cuentaIndividual: {
      total: 52,
      pedidos: []
    },

    seguimientoPedidos: {
      detectarCambios() {
        return registro.cambios;
      },

      reiniciar() {
        registro.reinicios++;
      }
    },

    view: {
      root: {
        querySelector() {
          return registro.enRecibo ? {} : null;
        }
      },

      receipt() {
        registro.renderizados++;
      }
    },

    async obtenerCuentaIndividual() {
      registro.consultas++;
      return this.cuentaIndividual;
    },

    pedidoParaVista() {
      return this.order;
    }
  });

  return { controlador, registro };
}

// PRUEBA 01

test("Detecta cuando el comensal está viendo su recibo", () => {
  const { controlador } = crearEntorno();

  assert.equal(controlador.estaEnRecibo(), true);
});

// PRUEBA 02

test("Detecta cuando el comensal abandona el recibo", () => {
  const { controlador, registro } = crearEntorno();

  registro.enRecibo = false;

  assert.equal(controlador.estaEnRecibo(), false);
});

// PRUEBA 03

test("Actualiza el recibo cuando cambia la cuenta individual", async () => {
  const { controlador, registro } = crearEntorno();

  await controlador.actualizarSeguimiento();

  assert.equal(registro.consultas, 1);
  assert.equal(registro.renderizados, 1);
  assert.equal(controlador.busy, false);
  assert.equal(controlador.consultandoSeguimiento, false);
});

// PRUEBA 04

test("No reconstruye el recibo cuando no existen cambios", async () => {
  const { controlador, registro } = crearEntorno();

  registro.cambios = false;

  await controlador.actualizarSeguimiento();

  assert.equal(registro.consultas, 1);
  assert.equal(registro.renderizados, 0);
});

// PRUEBA 05

test("No consulta pedidos sin un comensal identificado", async () => {
  const { controlador, registro } = crearEntorno();

  controlador.guest = null;

  await controlador.actualizarSeguimiento();

  assert.equal(registro.consultas, 0);
});

// PRUEBA 06

test("No consulta cuando no existe un pedido confirmado", async () => {
  const { controlador, registro } = crearEntorno();

  controlador.order = null;

  await controlador.actualizarSeguimiento();

  assert.equal(registro.consultas, 0);
});

// PRUEBA 07

test("Evita consultas mientras existe otra operación activa", async () => {
  const { controlador, registro } = crearEntorno();

  controlador.busy = true;

  await controlador.actualizarSeguimiento();

  assert.equal(registro.consultas, 0);
});

// PRUEBA 08

test("Evita consultas simultáneas de seguimiento", async () => {
  const { controlador, registro } = crearEntorno();

  controlador.consultandoSeguimiento = true;

  await controlador.actualizarSeguimiento();

  assert.equal(registro.consultas, 0);
});

// PRUEBA 09

test("No consulta si el usuario está fuera del recibo", async () => {
  const { controlador, registro } = crearEntorno();

  registro.enRecibo = false;

  await controlador.actualizarSeguimiento();

  assert.equal(registro.consultas, 0);
});

// PRUEBA 10

test("No consulta cuando el seguimiento no está inicializado", async () => {
  const { controlador, registro } = crearEntorno();

  controlador.seguimientoPedidos = null;

  await controlador.actualizarSeguimiento();

  assert.equal(registro.consultas, 0);
});

// PRUEBA 11

test("Descarta la actualización si cambia el comensal durante la consulta", async () => {
  const { controlador, registro } = crearEntorno();

  controlador.obtenerCuentaIndividual = async function () {
    this.guest = { id: 99 };
  };

  await controlador.actualizarSeguimiento();

  assert.equal(registro.renderizados, 0);
  assert.equal(controlador.busy, false);
});

// PRUEBA 12

test("Descarta la actualización si el usuario abandona el recibo", async () => {
  const { controlador, registro } = crearEntorno();

  controlador.obtenerCuentaIndividual = async () => {
    registro.enRecibo = false;
  };

  await controlador.actualizarSeguimiento();

  assert.equal(registro.renderizados, 0);
});

// PRUEBA 13

test("No renderiza una cuenta que no está disponible", async () => {
  const { controlador, registro } = crearEntorno();

  controlador.obtenerCuentaIndividual = async function () {
    this.cuentaIndividual = null;
  };

  await controlador.actualizarSeguimiento();

  assert.equal(registro.renderizados, 0);
});

// PRUEBA 14

test("Un fallo de conexión conserva la cuenta y permite futuras consultas", async () => {
  const { controlador, registro } = crearEntorno();

  const cuentaAnterior = controlador.cuentaIndividual;

  controlador.obtenerCuentaIndividual = async () => {
    throw new Error("Sin conexión");
  };

  await controlador.actualizarSeguimiento();

  assert.equal(controlador.cuentaIndividual, cuentaAnterior);
  assert.equal(registro.renderizados, 0);
  assert.equal(controlador.busy, false);
  assert.equal(controlador.consultandoSeguimiento, false);
});

// PRUEBA 15

test("Detener seguimiento limpia el temporizador y reinicia el modelo", () => {
  const { controlador, registro } = crearEntorno();

  controlador.detenerSeguimiento();

  assert.equal(controlador.temporizadorSeguimiento, null);
  assert.equal(registro.reinicios, 1);
});

// PRUEBA 16

test("Iniciar seguimiento crea un temporizador y permite detenerlo", () => {
  const { controlador } = crearEntorno();

  try {
    controlador.iniciarSeguimiento();

    assert.ok(controlador.seguimientoPedidos);
    assert.ok(controlador.temporizadorSeguimiento);
    assert.equal(controlador.consultandoSeguimiento, false);
  } finally {
    controlador.detenerSeguimiento();
  }

  assert.equal(controlador.temporizadorSeguimiento, null);
});