import test from "node:test";
import assert from "node:assert/strict";

import { ControladorEventos } from "../comensal/codigo/presentacion/controladores/ControladorEventos.js";
import { CarritoCompras } from "../comensal/codigo/dominio/modelos/CarritoCompras.js";
import { CalculadoraCuenta } from "../comensal/codigo/dominio/modelos/CalculadoraCuenta.js";

function crearEntorno() {
  const controlador = new ControladorEventos();
  const llamadas = [];

  Object.assign(controlador, {
    tableId: "05",
    table: { nombre: "Mesa 05" },
    guest: { id: 10, nombre: "Alejandra" },
    session: {},
    order: { id: 15, total: 52 },
    cart: new CarritoCompras(),
    checkout: new CalculadoraCuenta(52),

    products: [
      {
        id: 2,
        nombre: "Pique macho",
        precio: 52,
        disponible: true
      },
      {
        id: 3,
        nombre: "Limonada",
        precio: 12,
        disponible: false
      }
    ],

    busy: false,
    summaryOpen: false,
    detailId: null,

    api: {
      async registerGuest(mesaId, nombre) {
        llamadas.push(["registerGuest", mesaId, nombre]);

        return {
          id: 10,
          nombre,
          token: "token-prueba"
        };
      },

      setToken(token) {
        llamadas.push(["setToken", token]);
      }
    },

    view: {
      root: {
        querySelector() {
          return null;
        }
      },

      name(...args) {
        llamadas.push(["name", ...args]);
      },

      payment(...args) {
        llamadas.push(["payment", ...args]);
      },

      receipt(...args) {
        llamadas.push(["receipt", ...args]);
      },

      openSummary(...args) {
        llamadas.push(["openSummary", ...args]);
      },

      updateCart(...args) {
        llamadas.push(["updateCart", ...args]);
      },

      updateDetailQty(...args) {
        llamadas.push(["updateDetailQty", ...args]);
      }
    },

    saveSession() {
      llamadas.push(["saveSession"]);
    },

    async loadMenu() {
      llamadas.push(["loadMenu"]);
    },

    showMenu() {
      llamadas.push(["showMenu"]);
    },

    showDetail() {
      llamadas.push(["showDetail"]);
    },

    closeSummary() {
      this.summaryOpen = false;
      llamadas.push(["closeSummary"]);
    },

    pedidoParaVista() {
      return this.order;
    }
  });

  const metodos = [
    "init",
    "callWaiter",
    "startPayment",
    "openPayment",
    "confirm",
    "requestPayment",
    "checkPayment",
    "refreshOrder"
  ];

  for (const metodo of metodos) {
    controlador[metodo] = (...args) => {
      llamadas.push([metodo, ...args]);
    };
  }

  return { controlador, llamadas };
}

function eventoClick(action, datos = {}) {
  return {
    target: {
      closest() {
        return {
          dataset: { action, ...datos }
        };
      }
    }
  };
}

function eventoNombre(nombre) {
  return {
    target: {
      id: "name-form",
      elements: {
        name: { value: nombre }
      }
    },
    preventDefault() {}
  };
}

// REGISTRO DEL COMENSAL

test("Registra al comensal y conserva el token", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onSubmit(eventoNombre("Alejandra"));

  assert.equal(controlador.guest.id, 10);
  assert.equal(controlador.guest.nombre, "Alejandra");
  assert.equal(controlador.guest.token, "token-prueba");

  assert.ok(llamadas.some(x => x[0] === "saveSession"));
  assert.ok(llamadas.some(x => x[0] === "loadMenu"));
  assert.equal(controlador.busy, false);
});

test("Rechaza nombres demasiado cortos", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onSubmit(eventoNombre("A"));

  assert.ok(llamadas.some(
    x => x[0] === "name" && x[3]
  ));

  assert.ok(!llamadas.some(
    x => x[0] === "registerGuest"
  ));
});

test("Normaliza los espacios del nombre", async () => {
  const { controlador } = crearEntorno();

  await controlador.onSubmit(
    eventoNombre("  Alejandra   Sejas  ")
  );

  assert.equal(
    controlador.guest.nombre,
    "Alejandra Sejas"
  );
});

test("No registra dos veces durante una operación activa", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.busy = true;

  await controlador.onSubmit(eventoNombre("Alejandra"));

  assert.equal(llamadas.length, 0);
});

test("Muestra un error cuando el servidor no identifica al comensal", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.api.registerGuest = async () => ({});

  await controlador.onSubmit(eventoNombre("Alejandra"));

  assert.ok(llamadas.some(
    x => x[0] === "name" &&
    String(x[3]).includes("no confirmó")
  ));

  assert.equal(controlador.busy, false);
});

test("Permite reintentar el registro tras un fallo de conexión", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.api.registerGuest = async () => {
    throw new Error("Sin conexión");
  };

  await controlador.onSubmit(eventoNombre("Alejandra"));

  assert.ok(llamadas.some(
    x => x[0] === "name" &&
    x[3] === "Sin conexión"
  ));

  assert.equal(controlador.busy, false);
});

test("Ignora formularios que no corresponden al registro", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onSubmit({
    target: { id: "otro-formulario" }
  });

  assert.equal(llamadas.length, 0);
});

// NAVEGACIÓN Y ACCIONES

const acciones = [
  ["retry", "init"],
  ["call-waiter", "callWaiter"],
  ["close-summary", "closeSummary"],
  ["pay-confirmed", "startPayment"],
  ["keep-selecting", "showMenu"],
  ["confirm", "confirm"],
  ["add-more", "loadMenu"],
  ["start-payment", "startPayment"],
  ["pay", "requestPayment"],
  ["check-payment", "checkPayment"],
  ["refresh-order", "refreshOrder"],
  ["back-receipt", "receipt"]
];

for (const [accion, metodo] of acciones) {
  test(`La acción ${accion} ejecuta ${metodo}`, async () => {
    const { controlador, llamadas } = crearEntorno();

    await controlador.onClick(eventoClick(accion));

    assert.ok(llamadas.some(x => x[0] === metodo));
  });
}

test("Abre el resumen del carrito", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onClick(
    eventoClick("open-summary")
  );

  assert.equal(controlador.summaryOpen, true);
  assert.ok(llamadas.some(x => x[0] === "openSummary"));
});

test("Ignora acciones mientras existe una operación activa", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.busy = true;

  await controlador.onClick(eventoClick("confirm"));

  assert.equal(llamadas.length, 0);
});

test("Ignora clics sin una acción reconocida", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onClick({
    target: {
      closest() {
        return null;
      }
    }
  });

  assert.equal(llamadas.length, 0);
});

test("Permite descartar productos nuevos y pagar lo confirmado", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.cart.set(2, 3);

  await controlador.onClick(
    eventoClick("discard-and-pay")
  );

  assert.equal(controlador.cart.get(2), 0);
  assert.ok(llamadas.some(x => x[0] === "saveSession"));
  assert.ok(llamadas.some(x => x[0] === "openPayment"));
  assert.equal(controlador.order.id, 15);
});

test("Abre el detalle del producto seleccionado", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onClick(
    eventoClick("detail", { id: "2" })
  );

  assert.equal(controlador.detailId, "2");
  assert.ok(llamadas.some(x => x[0] === "showDetail"));
});

test("Cambia la categoría del menú", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onClick(
    eventoClick("category", { category: "Bebidas" })
  );

  assert.equal(controlador.category, "Bebidas");
  assert.ok(llamadas.some(x => x[0] === "showMenu"));
});

test("No permite agregar productos agotados", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onClick(
    eventoClick("plus", { id: "3" })
  );

  assert.equal(controlador.cart.get(3), 0);
  assert.equal(llamadas.length, 0);
});

test("No permite agregar productos inexistentes", async () => {
  const { controlador, llamadas } = crearEntorno();

  await controlador.onClick(
    eventoClick("plus", { id: "999" })
  );

  assert.equal(llamadas.length, 0);
});

// MODALIDADES DE PAGO

for (const metodo of ["qr", "efectivo"]) {
  test(`Permite seleccionar la modalidad ${metodo}`, async () => {
    const { controlador, llamadas } = crearEntorno();

    await controlador.onClick(
      eventoClick("method", { method: metodo })
    );

    assert.equal(controlador.checkout.method, metodo);
    assert.ok(llamadas.some(x => x[0] === "payment"));
  });
}

test("Rechaza modalidades de pago no permitidas", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout.setMethod("qr");

  await controlador.onClick(
    eventoClick("method", { method: "tarjeta" })
  );

  assert.equal(controlador.checkout.method, "qr");
  assert.equal(llamadas.length, 0);
});

test("No cambia la modalidad si no existe una cuenta preparada", async () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.checkout = null;

  await controlador.onClick(
    eventoClick("method", { method: "qr" })
  );

  assert.equal(llamadas.length, 0);
});

// ACCESIBILIDAD

test("Escape permite cerrar el resumen del pedido", () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.summaryOpen = true;

  let cancelado = false;

  controlador.onKeydown({
    key: "Escape",
    preventDefault() {
      cancelado = true;
    }
  });

  assert.equal(cancelado, true);
  assert.equal(controlador.summaryOpen, false);
  assert.ok(llamadas.some(x => x[0] === "closeSummary"));
});

test("Escape no altera la interfaz si el resumen está cerrado", () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.onKeydown({
    key: "Escape",
    preventDefault() {
      assert.fail("No debería interceptar el evento");
    }
  });

  assert.equal(llamadas.length, 0);
});

test("Ignora entradas ajenas al campo de propina", () => {
  const { controlador, llamadas } = crearEntorno();

  controlador.onInput({
    target: {
      id: "otro-campo",
      value: "10"
    }
  });

  assert.equal(controlador.checkout.tip(), 0);
  assert.equal(llamadas.length, 0);
});