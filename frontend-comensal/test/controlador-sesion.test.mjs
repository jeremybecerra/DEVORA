import test from "node:test";
import assert from "node:assert/strict";

import { ControladorSesion } from "../comensal/codigo/presentacion/controladores/ControladorSesion.js";

function crearEntorno() {
  const controlador = new ControladorSesion();
  const llamadas = [];

  const mesa = {
    id: "05",
    nombre: "Mesa 05",
    estado: "abierta"
  };

  Object.assign(controlador, {
    tableId: "05",
    table: mesa,
    session: {},
    guest: null,
    order: null,
    payment: null,
    operacionPedidoPendiente: null,

    cart: {
      snapshot() {
        return { 2: 1 };
      }
    },

    almacenamiento: {
      cargar() {
        return { name: "Alejandra" };
      },

      guardar(datos) {
        controlador.datosGuardados = datos;
      }
    },

    api: {
      async getMesa(id) {
        llamadas.push(["getMesa", id]);
        return mesa;
      }
    },

    view: {
      home() {
        llamadas.push(["home"]);
      },

      loading(mensaje) {
        llamadas.push(["loading", mensaje]);
      },

      state(...args) {
        llamadas.push(["state", ...args]);
      },

      setTable(mesa) {
        llamadas.push(["setTable", mesa]);
      },

      name(...args) {
        llamadas.push(["name", ...args]);
      },

      receipt(...args) {
        llamadas.push(["receipt", ...args]);
      },

      pending(...args) {
        llamadas.push(["pending", ...args]);
      }
    },

    detenerSeguimiento() {
      llamadas.push(["detenerSeguimiento"]);
    },

    iniciarSeguimiento() {
      llamadas.push(["iniciarSeguimiento"]);
    },

    async loadMenu() {
      llamadas.push(["loadMenu"]);
    },

    showMenu(mensaje) {
      llamadas.push(["showMenu", mensaje]);
    },

    async obtenerCuentaIndividual() {
      llamadas.push(["obtenerCuentaIndividual"]);
    },

    pedidoParaVista() {
      return this.order;
    }
  });

  return { controlador, llamadas, mesa };
}

// PRUEBA 01: Recuperación de sesión.

test("Recupera los datos almacenados de la sesión", () => {
  const { controlador } = crearEntorno();

  assert.deepEqual(
    controlador.loadSession(),
    { name: "Alejandra" }
  );
});

// PRUEBA 02: Guardado de sesión.

test("Guarda comensal, carrito y pedido confirmado", () => {
  const { controlador } = crearEntorno();

  controlador.session.name = "Alejandra";
  controlador.guest = { id: 10 };
  controlador.order = { id: 15 };

  controlador.saveSession();

  assert.equal(controlador.datosGuardados.name, "Alejandra");
  assert.equal(controlador.datosGuardados.guest.id, 10);
  assert.equal(controlador.datosGuardados.order.id, 15);
  assert.deepEqual(controlador.datosGuardados.cart, { 2: 1 });
  assert.equal(
    controlador.datosGuardados.operacionPedidoPendiente,
    null
  );
});

// PRUEBA 03: Persistencia de la clave de idempotencia.

test("Conserva la operación pendiente al guardar la sesión", () => {
  const { controlador } = crearEntorno();

  controlador.operacionPedidoPendiente = {
    clave: "clave-prueba",
    tipo: "crear",
    items: [{ productoId: 2, cantidad: 1 }]
  };

  controlador.saveSession();

  assert.deepEqual(
    controlador.datosGuardados.operacionPedidoPendiente,
    controlador.operacionPedidoPendiente
  );
});

// PRUEBA 04: Acceso sin mesa.

test("Sin identificación de mesa muestra la pantalla inicial", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.tableId = "";

  await controlador.init();

  assert.ok(llamadas.some(x => x[0] === "home"));
  assert.ok(!llamadas.some(x => x[0] === "getMesa"));
});

// PRUEBA 05: Identificación inválida.

test("Rechaza identificadores de mesa demasiado largos", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.tableId = "A".repeat(61);

  await controlador.init();

  assert.ok(llamadas.some(x => x[0] === "home"));
  assert.ok(!llamadas.some(x => x[0] === "getMesa"));
});

// PRUEBA 06: Mesa inexistente.

test("Informa cuando la mesa no existe", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.api.getMesa = async () => null;

  await controlador.init();

  assert.ok(llamadas.some(
    x => x[0] === "state" &&
    x[1] === "Mesa no encontrada"
  ));
});

// PRUEBA 07: Mesa cerrada.

test("Impide registrar pedidos en una mesa cerrada", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.api.getMesa = async () => ({
    id: "05",
    estado: "cerrada"
  });

  await controlador.init();

  assert.ok(llamadas.some(
    x => x[0] === "state" &&
    x[1] === "Mesa cerrada"
  ));

  assert.ok(!llamadas.some(x => x[0] === "loadMenu"));
});

// PRUEBA 08: Nuevo comensal.

test("Una mesa abierta solicita identificar al nuevo comensal", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.init();

  assert.ok(llamadas.some(x => x[0] === "setTable"));
  assert.ok(llamadas.some(x => x[0] === "name"));
  assert.ok(llamadas.some(x => x[0] === "iniciarSeguimiento"));
});

// PRUEBA 09: Nombre almacenado.

test("Recupera el nombre escrito anteriormente", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.session.name = "Alejandra";

  await controlador.init();

  const llamada = llamadas.find(x => x[0] === "name");

  assert.equal(llamada[2], "Alejandra");
});

// PRUEBA 10: Comensal identificado.

test("Un comensal identificado recupera su menú", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.guest = {
    id: 10,
    nombre: "Alejandra"
  };

  await controlador.init();

  assert.ok(llamadas.some(x => x[0] === "loadMenu"));
  assert.ok(!llamadas.some(x => x[0] === "name"));
});

// PRUEBA 11: Pedido confirmado.

test("Recupera el recibo y la cuenta del pedido confirmado", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.guest = { id: 10 };
  controlador.order = { id: 15, total: 52 };

  await controlador.init();

  assert.ok(llamadas.some(
    x => x[0] === "obtenerCuentaIndividual"
  ));

  assert.ok(llamadas.some(x => x[0] === "receipt"));
  assert.ok(!llamadas.some(x => x[0] === "name"));
});

// PRUEBA 12: Recuperación de pedido incierto.

test("Una operación pendiente solicita reintentar los mismos productos", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.guest = { id: 10 };

  controlador.operacionPedidoPendiente = {
    clave: "clave-pendiente",
    tipo: "crear"
  };

  await controlador.init();

  assert.ok(llamadas.some(x => x[0] === "loadMenu"));

  const aviso = llamadas.find(x => x[0] === "showMenu");

  assert.match(aviso[1], /pedido sin confirmar/i);

  assert.equal(
    controlador.operacionPedidoPendiente.clave,
    "clave-pendiente"
  );
});

// PRUEBA 13: Error de conexión.

test("Un fallo del servidor muestra el estado sin conexión", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.api.getMesa = async () => {
    throw new Error("Servidor no disponible");
  };

  await controlador.init();

  assert.ok(llamadas.some(
    x => x[0] === "state" &&
    x[1] === "Sin conexión" &&
    x[2] === "Servidor no disponible" &&
    x[3] === true
  ));

  assert.ok(!llamadas.some(
    x => x[0] === "iniciarSeguimiento"
  ));
});