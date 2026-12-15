import test from "node:test";
import assert from "node:assert/strict";
import { ClienteHttp } from "../comensal/codigo/infraestructura/comunicacion/ClienteHttp.js";
import { RepositorioComensalHttp } from "../comensal/codigo/infraestructura/repositorios/RepositorioComensalHttp.js";
import { prepararOperacionPedido, generarClavePedido } from "../comensal/codigo/dominio/modelos/IdempotenciaPedidos.js";
import { ControladorPedidos } from "../comensal/codigo/presentacion/controladores/ControladorPedidos.js";
import { ControladorSesion } from "../comensal/codigo/presentacion/controladores/ControladorSesion.js";

const items = [{ productoId: 2, cantidad: 1 }];
const entrada = { mesaId: "05", comensalId: 10, items };
const pedido = { id: 15, total: 52, detalles: [{ detalleId: 1, productoId: 2, nombre: "Pique", cantidad: 1, precio: 52, subtotal: 52, estado: "pendiente" }] };
function crearEntorno() {
  const llamadas = [];
  const cliente = new ClienteHttp("http://localhost/api", { pedidos: "/pedidos", agregar: id => `/pedidos/${id}/items` }, async (url, options) => {
    llamadas.push({ url, ...options });
    return { ok: true, status: 200, json: async () => pedido };
  });
  const repo = new RepositorioComensalHttp(cliente);
  repo.setToken("token-prueba");
  return { repo, llamadas };
}
test("crear pedido transmite clave y token a través del repositorio", async () => {
  const { repo, llamadas } = crearEntorno();
  await repo.createOrder("05", 10, items, "clave-crear");
  assert.equal(llamadas[0].headers["Idempotency-Key"], "clave-crear");
  assert.equal(llamadas[0].headers.Authorization, "Bearer token-prueba");
  assert.deepEqual(JSON.parse(llamadas[0].body), entrada);
});
test("agregar productos transmite la clave de idempotencia", async () => {
  const { repo, llamadas } = crearEntorno();
  await repo.addItems(15, items, "clave-agregar");
  assert.equal(llamadas[0].url, "http://localhost/api/pedidos/15/items");
  assert.equal(llamadas[0].headers["Idempotency-Key"], "clave-agregar");
  assert.deepEqual(JSON.parse(llamadas[0].body), { items });
});
test("llamadas antiguas sin clave conservan compatibilidad", async () => {
  const { repo, llamadas } = crearEntorno();
  await repo.createOrder("05", 10, items);
  assert.equal(llamadas[0].headers["Idempotency-Key"], undefined);
});
test("UUID v4 también funciona en HTTP local sin randomUUID", () => {
  const clave = generarClavePedido({ getRandomValues: bytes => bytes.fill(17) });
  assert.match(clave, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
test("reutiliza la clave incluso si cambia el pedido actual tras una recarga", () => {
  const op = prepararOperacionPedido(null, entrada, () => "original");
  const restaurada = JSON.parse(JSON.stringify(op));
  assert.deepEqual(prepararOperacionPedido(restaurada, { ...entrada, orderId: 15 }, () => "otra"), op);
});
test("un carrito modificado no se envía con la clave de una operación incierta", () => {
  const op = prepararOperacionPedido(null, entrada, () => "original");
  assert.throws(() => prepararOperacionPedido(op, { ...entrada, items: [{ productoId: 2, cantidad: 3 }] }), /Restablece/);
});
function controlador(api, order = null) {
  const c = new ControladorPedidos();
  Object.assign(c, {
    api, order, tableId: "05", guest: { id: 10 }, table: {}, products: [], session: {},
    cart: { items: () => items, snapshot: () => ({ 2: 1 }) }, busy: false,
    showMenu() {}, status() {}, view: { receipt() {} },
    almacenamiento: { guardar(data) { c.guardado = JSON.parse(JSON.stringify(data)); } },
    saveSession: ControladorSesion.prototype.saveSession,
    async obtenerCuentaIndividual() { return null; }
  });
  return c;
}
test("confirmación tras fallo de red reutiliza clave y limpia al confirmar", async () => {
  const claves = [];
  const c = controlador({ async createOrder(m, g, i, clave) { claves.push(clave); if (claves.length === 1) throw new Error("red"); return pedido; } });
  await c.confirm();
  assert.ok(c.operacionPedidoPendiente.clave);
  assert.equal(c.guardado.operacionPedidoPendiente.clave, claves[0]);
  c.operacionPedidoPendiente = JSON.parse(JSON.stringify(c.guardado.operacionPedidoPendiente));
  await c.confirm();
  assert.equal(claves[0], claves[1]);
  assert.equal(c.operacionPedidoPendiente, null);
  assert.equal(c.guardado.operacionPedidoPendiente, null);
  c.cart = { items: () => items, snapshot: () => ({ 2: 1 }) };
  c.api.addItems = async (id, i, clave) => { claves.push(clave); return pedido; };
  await c.confirm();
  assert.notEqual(claves[2], claves[1]);
});
test("agregado reintentado conserva el mismo pedido y clave", async () => {
  const llamadas = [];
  const c = controlador({ async addItems(id, i, clave) { llamadas.push({ id, clave }); if (llamadas.length === 1) throw new Error("red"); return pedido; } }, pedido);
  await c.confirm(); await c.confirm();
  assert.deepEqual(llamadas[0], llamadas[1]);
  assert.equal(c.operacionPedidoPendiente, null);
});
test("PEDIDO_CERRADO crea con clave propia y reintenta esa creación", async () => {
  const claves = [];
  const c = controlador({
    async addItems(id, i, clave) { claves.push(clave); throw Object.assign(new Error("cerrado"), { codigo: "PEDIDO_CERRADO" }); },
    async createOrder(m, g, i, clave) { claves.push(clave); if (claves.length === 2) throw new Error("red"); return pedido; }
  }, pedido);
  await c.confirm();
  assert.equal(c.operacionPedidoPendiente.tipo, "crear");
  await c.confirm();
  assert.notEqual(claves[0], claves[1]);
  assert.equal(claves[1], claves[2]);
  assert.equal(claves.length, 3);
});
test("un cambio del carrito tras fallo incierto no dispara otro envío", async () => {
  let llamadas = 0;
  const c = controlador({ async createOrder() { llamadas++; throw new Error("red"); } });
  await c.confirm();
  c.cart = { items: () => [{ productoId: 2, cantidad: 2 }], snapshot: () => ({ 2: 2 }) };
  await c.confirm();
  assert.equal(llamadas, 1);
  assert.ok(c.operacionPedidoPendiente.clave);
});
