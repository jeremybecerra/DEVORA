import test from "node:test";
import assert from "node:assert/strict";

// Configurar el modo demostracion antes de importar los controladores.
globalThis.location = {
  search: "?demo=1",
  pathname: "/",
  href: "http://localhost/?demo=1"
};

const { ControladorPagos } = await import(
  "../comensal/codigo/presentacion/controladores/ControladorPagos.js"
);

const { ControladorSesion } = await import(
  "../comensal/codigo/presentacion/controladores/ControladorSesion.js"
);

const { CalculadoraCuenta } = await import(
  "../comensal/codigo/dominio/modelos/CalculadoraCuenta.js"
);

const { config } = await import(
  "../comensal/codigo/configuracion/Configuracion.js"
);

function entorno() {
  const c = new ControladorPagos();
  const llamadas = [];

  const pago = {
    id: 8,
    metodo: "qr",
    estado: "pendiente_pago",
    propina: 0,
    totalPagar: 52,
    solicitadoEn: Date.now() - 20000
  };

  Object.assign(c, {
    table: { nombre: "Mesa 05" },
    tableId: "05",
    guest: { id: 10 },
    order: { id: 15, total: 52 },
    payment: null,
    checkout: new CalculadoraCuenta(52),
    busy: false,
    session: {},

    cart: {
      empty: () => true,
      items: () => []
    },

    api: {
      async requestPayment() {
        return { ...pago };
      },

      async confirmDemoPayment() {
        return { ...pago, estado: "pagado" };
      },

      endSession(...args) {
        llamadas.push(["endSession", ...args]);
      },

      setToken(token) {
        llamadas.push(["setToken", token]);
      }
    },

    almacenamiento: {
      borrar() { llamadas.push(["borrar"]); }
    },

    view: {
      payment(...args) {
        llamadas.push(["payment", ...args]);
      },

      pending(...args) {
        llamadas.push(["pending", ...args]);
      },

      confirmPay(...args) {
        llamadas.push(["confirmPay", ...args]);
      },

      thankYou(...args) {
        llamadas.push(["thankYou", ...args]);
      }
    },

    pedidoParaVista() { return this.order; },

    saveSession() {
      llamadas.push(["saveSession"]);
    },

    status(...args) {
      llamadas.push(["status", ...args]);
    }
  });

  c.checkout.setMethod("qr");

  return { c, pago, llamadas };
}

test("Las pruebas ejecutan realmente la configuracion demo", () => {
  assert.equal(config.demo, true);
});

test("El inicio del pago advierte sobre productos sin confirmar", async () => {
  const { c, llamadas } = entorno();

  c.cart = {
    empty: () => false,
    items: () => [{ productoId: 2, cantidad: 1 }]
  };

  await c.startPayment();

  assert.ok(llamadas.some(x => x[0] === "confirmPay"));
  assert.equal(c.summaryOpen, false);
  assert.equal(c.detailId, null);
});

test("El inicio del pago abre la cuenta si no hay nuevos productos", async () => {
  const { c, llamadas } = entorno();

  await c.startPayment();

  assert.ok(llamadas.some(x => x[0] === "payment"));
  assert.equal(c.checkout.total(), 52);
});

test("No inicia el pago si no hay pedido confirmado", async () => {
  const { c, llamadas } = entorno();

  c.order = null;
  await c.startPayment();

  assert.equal(llamadas.length, 0);
});

test("La solicitud demo registra el pago pendiente", async () => {
  const { c, llamadas } = entorno();

  let programado = false;

  c.programarConfirmacionDemo = () => programado = true;

  await c.requestPayment();

  assert.equal(c.payment.estado, "pendiente_pago");
  assert.equal(programado, true);
  assert.ok(llamadas.some(x => x[0] === "pending"));
  assert.equal(c.busy, false);
});

test("Una respuesta demo pagada finaliza el proceso", async () => {
  const { c, pago } = entorno();
  let finalizado = false;

  c.api.requestPayment = async () => ({
    ...pago,
    estado: "pagado"
  });

  c.finishPayment = () => finalizado = true;

  await c.requestPayment();

  assert.equal(finalizado, true);
});

test("Consultar el pago demo confirma su estado", async () => {
  const { c, pago } = entorno();
  let finalizado = false;

  c.payment = pago;
  c.finishPayment = () => finalizado = true;

  await c.checkPayment();

  assert.equal(c.payment.estado, "pagado");
  assert.equal(finalizado, true);
  assert.equal(c.busy, false);
});

test("La consulta conserva el estado pendiente si aun no fue confirmado", async () => {
  const { c, pago, llamadas } = entorno();

  c.payment = pago;
  c.api.confirmDemoPayment = async () => pago;

  await c.checkPayment();

  assert.ok(llamadas.some(x => x[0] === "pending"));
  assert.equal(c.payment.estado, "pendiente_pago");
});

test("Una consulta demo fallida informa el error", async () => {
  const { c, pago, llamadas } = entorno();

  c.payment = pago;

  c.api.confirmDemoPayment = async () => {
    throw new Error("Sin conexion");
  };

  await c.checkPayment();

  assert.ok(llamadas.some(x =>
    x[0] === "status" && x[1] === "Sin conexion"
  ));

  assert.equal(c.busy, false);
});

test("Sin pago pendiente no se solicita confirmacion", async () => {
  const { c, llamadas } = entorno();

  await c.checkPayment();

  assert.equal(llamadas.length, 0);
});

test("La confirmacion automatica demo ejecuta la consulta programada", async () => {
  const { c, pago } = entorno();

  c.payment = pago;

  let finalizado = false;

  c.finishPayment = () => finalizado = true;

  try {
    c.programarConfirmacionDemo();

    await new Promise(resolve => setTimeout(resolve, 40));

    assert.equal(c.payment.estado, "pagado");
    assert.equal(finalizado, true);
  } finally {
    clearTimeout(c.temporizadorPago);
  }
});

test("Un fallo automatico de pago mantiene la informacion pendiente", async () => {
  const { c, pago, llamadas } = entorno();

  c.payment = pago;

  c.api.confirmDemoPayment = async () => {
    throw new Error("Sin conexion");
  };

  try {
    c.programarConfirmacionDemo();

    await new Promise(resolve => setTimeout(resolve, 40));

    assert.ok(llamadas.some(x =>
      x[0] === "pending" &&
      String(x[4]).includes("simulación")
    ));
  } finally {
    clearTimeout(c.temporizadorPago);
  }
});

test("Finalizar el pago demo limpia completamente la sesion", () => {
  const { c, pago, llamadas } = entorno();

  c.payment = { ...pago, estado: "pagado" };

  const anterior = globalThis.history;

  globalThis.history = {
    replaceState() {}
  };

  try {
    c.finishPayment();

    assert.equal(c.guest, null);
    assert.equal(c.order, null);
    assert.equal(c.payment, null);
    assert.equal(c.checkout, null);
    assert.equal(c.tableId, null);

    assert.ok(llamadas.some(x => x[0] === "borrar"));
    assert.ok(llamadas.some(x => x[0] === "thankYou"));
  } finally {
    if (anterior === undefined) delete globalThis.history;
    else globalThis.history = anterior;
  }
});

function sesionDemo(estado) {
  const c = new ControladorSesion();
  const llamadas = [];

  Object.assign(c, {
    tableId: "05",
    session: {},
    payment: { id: 8, estado },

    detenerSeguimiento() {},

    api: {
      async getMesa() {
        return { nombre: "Mesa 05", estado: "abierta" };
      }
    },

    view: {
      loading() {},
      setTable() {},
      pending() { llamadas.push("pending"); },
      state(...args) { llamadas.push(args); }
    },

    finishPayment() {
      llamadas.push("finishPayment");
    },

    programarConfirmacionDemo() {
      llamadas.push("programarConfirmacionDemo");
    }
  });

  return { c, llamadas };
}

test("La sesion demo recupera un pago ya confirmado", async () => {
  const { c, llamadas } = sesionDemo("pagado");

  await c.init();

  assert.ok(llamadas.includes("finishPayment"));
});

test("La sesion demo recupera un pago pendiente", async () => {
  const { c, llamadas } = sesionDemo("pendiente_pago");

  await c.init();

  assert.ok(llamadas.includes("pending"));
  assert.ok(llamadas.includes("programarConfirmacionDemo"));
});
