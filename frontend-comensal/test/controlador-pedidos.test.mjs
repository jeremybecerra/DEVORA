import test from "node:test";
import assert from "node:assert/strict";
import { ControladorPedidos } from "../comensal/codigo/presentacion/controladores/ControladorPedidos.js";
import { CarritoCompras } from "../comensal/codigo/dominio/modelos/CarritoCompras.js";

const pedido = {
  id: 15,
  total: 52,
  detalles: [{
    detalleId: 1,
    productoId: 2,
    nombre: "Pique macho",
    cantidad: 1,
    precio: 52,
    subtotal: 52,
    estado: "pendiente"
  }]
};

function entorno() {
  const c = new ControladorPedidos();
  const llamadas = [];

  Object.assign(c, {
    tableId: "05",
    table: { nombre: "Mesa 05" },
    guest: { id: 10 },
    order: structuredClone(pedido),
    cart: new CarritoCompras(),
    products: [],
    busy: false,
    session: {},
    cuentaIndividual: null,
    operacionPedidoPendiente: null,

    api: {
      async getCuenta() {
        llamadas.push(["getCuenta"]);
        return {
          total: "52",
          pedidos: [structuredClone(pedido)],
          modalidadPago: "efectivo",
          pagoDemoEstado: "pendiente"
        };
      },

      async callWaiter(...args) {
        llamadas.push(["callWaiter", ...args]);
      },

      async createOrder() {
        return structuredClone(pedido);
      },

      async addItems() {
        return structuredClone(pedido);
      }
    },

    saveSession() {
      llamadas.push(["saveSession"]);
      this.pendienteGuardada = this.operacionPedidoPendiente;
    },

    showMenu(...args) {
      llamadas.push(["showMenu", ...args]);
    },

    status(...args) {
      llamadas.push(["status", ...args]);
    },

    view: {
      receipt(...args) {
        llamadas.push(["receipt", ...args]);
      }
    }
  });

  return { c, llamadas };
}

test("Recupera y normaliza la cuenta individual", async () => {
  const { c, llamadas } = entorno();
  const cuenta = await c.obtenerCuentaIndividual();
  assert.equal(cuenta.total, 52);
  assert.equal(cuenta.pedidos.length, 1);
  assert.equal(c.guest.modalidadPago, "efectivo");
  assert.ok(llamadas.some(x => x[0] === "saveSession"));
});

test("No consulta una cuenta sin comensal identificado", async () => {
  const { c, llamadas } = entorno();
  c.guest = null;
  assert.equal(await c.obtenerCuentaIndividual(), null);
  assert.equal(llamadas.length, 0);
});

for (const cuenta of [
  null,
  { pedidos: null, total: 52 },
  { pedidos: [], total: -1 },
  { pedidos: [], total: "incorrecto" },
  { pedidos: [], total: null }
]) {
  test(`Rechaza cuenta invalida ${JSON.stringify(cuenta)}`, async () => {
    const { c } = entorno();
    c.api.getCuenta = async () => cuenta;
    await assert.rejects(c.obtenerCuentaIndividual(), /cuenta inválida/);
  });
}

test("Actualiza el estado del pedido desde la cuenta individual", async () => {
  const { c } = entorno();
  const actualizado = structuredClone(pedido);
  actualizado.detalles[0].estado = "entregado";
  c.api.getCuenta = async () => ({
    total: 52,
    pedidos: [actualizado]
  });

  await c.obtenerCuentaIndividual();
  assert.equal(c.order.detalles[0].estado, "entregado");
});

test("Conserva el pedido cuando no existe cuenta acumulada", () => {
  const { c } = entorno();
  assert.equal(c.pedidoParaVista(), c.order);
});

test("La vista acumula los detalles de varios pedidos", async () => {
  const { c } = entorno();
  const segundo = structuredClone(pedido);
  segundo.id = 16;

  c.api.getCuenta = async () => ({
    total: 104,
    pedidos: [pedido, segundo]
  });

  await c.obtenerCuentaIndividual();

  const vista = c.pedidoParaVista();
  assert.equal(vista.total, 104);
  assert.equal(vista.detalles.length, 2);
  assert.equal(vista.pedidos.length, 2);
});

test("No confirma un carrito vacio", async () => {
  const { c, llamadas } = entorno();
  await c.confirm();
  assert.ok(llamadas.some(x =>
    x[0] === "showMenu" && /al menos un producto/.test(x[1])
  ));
});

test("No confirma durante otra operacion", async () => {
  const { c, llamadas } = entorno();
  c.busy = true;
  await c.confirm();
  assert.equal(llamadas.length, 0);
});

for (const status of [400, 404, 409, 422]) {
  test(`El rechazo HTTP ${status} libera la operacion pendiente`, async () => {
    const { c, llamadas } = entorno();
    c.order = null;
    c.cart = {
      items: () => [{ productoId: 2, cantidad: 1 }],
      snapshot: () => ({ 2: 1 })
    };

    c.api.createOrder = async () => {
      throw Object.assign(new Error("Producto no disponible"), { status });
    };

    await c.confirm();

    assert.equal(c.operacionPedidoPendiente, null);
    assert.equal(c.pendienteGuardada, null);
    assert.equal(c.busy, false);
    assert.deepEqual(c.cart.snapshot(), { 2: 1 });

    assert.ok(llamadas.some(x =>
      x[0] === "showMenu" && x[1] === "Producto no disponible"
    ));
  });
}

test("Tras un error 409 se puede corregir el carrito y confirmar", async () => {
  const { c } = entorno();
  c.order = null;
  let cantidad = 1;
  const claves = [];

  c.cart = {
    items: () => [{ productoId: 2, cantidad }],
    snapshot: () => ({ 2: cantidad })
  };

  c.api.createOrder = async (mesa, comensal, items, clave) => {
    claves.push(clave);

    if (claves.length === 1) {
      throw Object.assign(new Error("Agotado"), { status: 409 });
    }

    assert.equal(items[0].cantidad, 2);
    return structuredClone(pedido);
  };

  await c.confirm();
  cantidad = 2;
  await c.confirm();

  assert.equal(claves.length, 2);
  assert.notEqual(claves[0], claves[1]);
  assert.equal(c.operacionPedidoPendiente, null);
  assert.equal(c.order.id, 15);
});

test("Un pedido confirmado conserva el recibo si falla la cuenta acumulada", async () => {
  const { c, llamadas } = entorno();
  c.order = null;
  c.cart = {
    items: () => [{ productoId: 2, cantidad: 1 }],
    snapshot: () => ({ 2: 1 })
  };

  c.api.getCuenta = async () => {
    throw new Error("Sin conexion");
  };

  await c.confirm();

  assert.equal(c.order.id, 15);
  assert.equal(c.cuentaIndividual, null);
  assert.ok(llamadas.some(x => x[0] === "receipt"));
  assert.ok(llamadas.some(x =>
    x[0] === "status" && /Pedido registrado/.test(x[1])
  ));
});

test("La llamada al mesero identifica mesa y comensal", async () => {
  const { c, llamadas } = entorno();
  const boton = { disabled: false };
  await c.callWaiter(boton);

  assert.ok(llamadas.some(x =>
    x[0] === "callWaiter" && x[1] === "05" && x[2] === 10
  ));

  assert.equal(boton.disabled, false);
});

test("Un fallo al llamar al mesero rehabilita el boton", async () => {
  const { c, llamadas } = entorno();
  const boton = { disabled: false };

  c.api.callWaiter = async () => {
    throw new Error("Sin conexion");
  };

  await c.callWaiter(boton);
  assert.equal(boton.disabled, false);
  assert.ok(llamadas.some(x =>
    x[0] === "status" && x[2] === true
  ));
});

test("No llama al mesero si no existe mesa", async () => {
  const { c, llamadas } = entorno();
  c.table = null;
  await c.callWaiter({});
  assert.equal(llamadas.length, 0);
});

test("Actualizar pedido recupera la cuenta y renderiza el recibo", async () => {
  const { c, llamadas } = entorno();
  await c.refreshOrder();

  assert.ok(llamadas.some(x => x[0] === "getCuenta"));
  assert.ok(llamadas.some(x => x[0] === "receipt"));
  assert.equal(c.busy, false);
});

test("Un fallo de actualizacion conserva el pedido", async () => {
  const { c, llamadas } = entorno();
  c.api.getCuenta = async () => {
    throw new Error("Sin conexion");
  };

  await c.refreshOrder();

  assert.equal(c.order.id, 15);
  assert.equal(c.busy, false);
  assert.ok(llamadas.some(x =>
    x[0] === "status" && x[2] === true
  ));
});

test("No actualiza un pedido inexistente", async () => {
  const { c, llamadas } = entorno();
  c.order = null;
  await c.refreshOrder();
  assert.equal(llamadas.length, 0);
});
