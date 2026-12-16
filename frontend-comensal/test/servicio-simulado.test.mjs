import test from "node:test";
import assert from "node:assert/strict";

import { ServicioDatosSimulados } from "../comensal/codigo/infraestructura/simulacion/ServicioDatosSimulados.js";

test("El servicio demo distingue mesas abiertas, cerradas e inexistentes", async () => {
  const servicio = new ServicioDatosSimulados();

  const [abierta, cerrada, inexistente] = await Promise.all([
    servicio.getMesa("05"),
    servicio.getMesa("02"),
    servicio.getMesa("99")
  ]);

  assert.equal(abierta.estado, "abierta");
  assert.equal(cerrada.estado, "cerrada");
  assert.equal(inexistente, null);
});

test("El registro demo identifica mesa y comensal", async () => {
  const servicio = new ServicioDatosSimulados();

  const guest = await servicio.registerGuest("05", "Alejandra");

  assert.match(guest.id, /^demo-/);
  assert.equal(guest.mesaId, "05");
  assert.equal(guest.nombre, "Alejandra");
});

test("La llamada demo al mesero permanece simulada", async () => {
  const servicio = new ServicioDatosSimulados();

  const resultado = await servicio.callWaiter("05");

  assert.deepEqual(resultado, {
    mesaId: "05",
    estado: "simulado"
  });
});

test("El servicio rechaza pedidos sin productos", async () => {
  const servicio = new ServicioDatosSimulados();

  await assert.rejects(
    servicio.createOrder("05", 10, []),
    /al menos un producto/
  );
});

test("El servicio rechaza productos agotados", async () => {
  const servicio = new ServicioDatosSimulados();

  await assert.rejects(
    servicio.createOrder("05", 10, [{
      productoId: 6,
      cantidad: 1
    }]),
    /ya no está disponible/
  );
});

test("El servicio permite consultar un pedido registrado", async () => {
  const servicio = new ServicioDatosSimulados();

  const pedido = await servicio.createOrder("05", 10, [{
    productoId: 1,
    cantidad: 2
  }]);

  const recuperado = await servicio.getOrder(pedido.id);

  assert.equal(recuperado.id, pedido.id);
  assert.equal(recuperado.total, 84);

  recuperado.total = 0;

  assert.equal(servicio.orders[pedido.id].total, 84);
});

test("El servicio rechaza consultar pedidos inexistentes", async () => {
  const servicio = new ServicioDatosSimulados();

  await assert.rejects(
    servicio.getOrder("inexistente"),
    /No se encontró el pedido/
  );
});

test("El servicio rechaza agregar a pedidos inexistentes", async () => {
  const servicio = new ServicioDatosSimulados();

  await assert.rejects(
    servicio.addItems("inexistente", []),
    /No se encontró el pedido/
  );
});

test("El servicio rechaza agregar una seleccion vacia", async () => {
  const servicio = new ServicioDatosSimulados();

  const pedido = await servicio.createOrder("05", 10, [{
    productoId: 1,
    cantidad: 1
  }]);

  await assert.rejects(
    servicio.addItems(pedido.id, []),
    /al menos un producto/
  );
});

test("El servicio rechaza agregar productos agotados", async () => {
  const servicio = new ServicioDatosSimulados();

  const pedido = await servicio.createOrder("05", 10, [{
    productoId: 1,
    cantidad: 1
  }]);

  await assert.rejects(
    servicio.addItems(pedido.id, [{
      productoId: 6,
      cantidad: 1
    }]),
    /ya no está disponible/
  );

  assert.equal(servicio.orders[pedido.id].total, 42);
});

test("El servicio no permite pagar un pedido inexistente", async () => {
  const servicio = new ServicioDatosSimulados();

  await assert.rejects(
    servicio.requestPayment("inexistente", "qr", 0),
    /No se encontró el pedido/
  );
});

test("El servicio permite registrar y confirmar un pago QR simulado", async () => {
  const servicio = new ServicioDatosSimulados();

  const pedido = await servicio.createOrder("05", 10, [{
    productoId: 1,
    cantidad: 1
  }]);

  const pago = await servicio.requestPayment(
    pedido.id,
    "qr",
    3.75
  );

  assert.equal(pago.estado, "pendiente_pago");
  assert.equal(pago.totalPagar, 45.75);

  const recuperado = await servicio.getPayment(pago.id);

  assert.equal(recuperado.id, pago.id);

  const confirmado = await servicio.confirmDemoPayment(pago.id);

  assert.equal(confirmado.estado, "pagado");

  servicio.endSession(pedido.id, pago.id);

  assert.equal(servicio.orders[pedido.id], undefined);
  assert.equal(servicio.payments[pago.id], undefined);
});

test("El servicio rechaza consultas de pagos inexistentes", async () => {
  const servicio = new ServicioDatosSimulados();

  await assert.rejects(
    servicio.getPayment("inexistente"),
    /No se encontró el pago/
  );
});

test("El servicio rechaza confirmar pagos inexistentes", async () => {
  const servicio = new ServicioDatosSimulados();

  await assert.rejects(
    servicio.confirmDemoPayment("inexistente"),
    /No se encontró el pago/
  );
});

test("El servicio recupera el almacenamiento demo corrupto", () => {
  const anterior = globalThis.sessionStorage;

  globalThis.sessionStorage = {
    getItem: () => "{JSON incorrecto"
  };

  try {
    const servicio = new ServicioDatosSimulados();

    assert.deepEqual(servicio.orders, {});
    assert.deepEqual(servicio.payments, {});
    assert.deepEqual(servicio.times, {});
  } finally {
    if (anterior === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = anterior;
  }
});

test("El servicio tolera almacenamiento bloqueado", () => {
  const anterior = globalThis.sessionStorage;

  globalThis.sessionStorage = {
    getItem: () => "{}",
    setItem() {
      throw new Error("Almacenamiento bloqueado");
    }
  };

  try {
    const servicio = new ServicioDatosSimulados();

    assert.doesNotThrow(() => servicio.save());
  } finally {
    if (anterior === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = anterior;
  }
});

test("Los tiempos demo se regeneran cuando son invalidos", async () => {
  const servicio = new ServicioDatosSimulados();

  servicio.times = {
    1: -1,
    2: 100,
    3: 10.5
  };

  const menu = await servicio.getMenu();

  assert.ok(menu.every(p =>
    Number.isInteger(p.tiempoEstimado) &&
    p.tiempoEstimado >= 5 &&
    p.tiempoEstimado <= 20
  ));
});
