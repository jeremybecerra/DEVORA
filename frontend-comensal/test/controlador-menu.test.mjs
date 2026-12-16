import test from "node:test";
import assert from "node:assert/strict";

import { ControladorMenu } from "../comensal/codigo/presentacion/controladores/ControladorMenu.js";
import { CarritoCompras } from "../comensal/codigo/dominio/modelos/CarritoCompras.js";

function entorno() {
  const c = new ControladorMenu();
  const llamadas = [];

  const productos = [
    {
      id: 1,
      nombre: "Hamburguesa",
      precio: 42,
      categoria: "Platos",
      disponible: true
    },
    {
      id: 2,
      nombre: "Limonada",
      precio: 15,
      categoria: "Bebidas",
      disponible: true
    },
    {
      id: 3,
      nombre: "Postre",
      precio: 25,
      categoria: "Postres",
      disponible: false
    }
  ];

  Object.assign(c, {
    table: { nombre: "Mesa 05" },
    guest: { id: 10 },
    order: null,
    cart: new CarritoCompras(),
    products: [],
    category: null,
    summaryOpen: false,
    detailId: null,
    busy: false,

    api: {
      async getMenu() {
        return structuredClone(productos);
      }
    },

    view: {
      loading(...args) {
        llamadas.push(["loading", ...args]);
      },
      menu(...args) {
        llamadas.push(["menu", ...args]);
      },
      state(...args) {
        llamadas.push(["state", ...args]);
      },
      detail(...args) {
        llamadas.push(["detail", ...args]);
      },
      closeSummary() {
        llamadas.push(["closeSummary"]);
      },
      root: {
        querySelector(selector) {
          return {
            focus() {
              llamadas.push(["focus", selector]);
            }
          };
        }
      }
    },

    saveSession() {
      llamadas.push(["saveSession"]);
    }
  });

  return { c, llamadas, productos };
}

test("Carga y valida los productos del menu", async () => {
  const { c, llamadas } = entorno();

  await c.loadMenu();

  assert.equal(c.products.length, 3);
  assert.equal(c.category, "Platos");
  assert.ok(llamadas.some(x => x[0] === "loading"));
  assert.ok(llamadas.some(x => x[0] === "saveSession"));
  assert.ok(llamadas.some(x => x[0] === "menu"));
});

test("Conserva una categoria que sigue disponible", async () => {
  const { c } = entorno();

  c.category = "Bebidas";

  await c.loadMenu();

  assert.equal(c.category, "Bebidas");
});

test("Selecciona otra categoria si la anterior desaparecio", async () => {
  const { c } = entorno();

  c.category = "Categoria inexistente";

  await c.loadMenu();

  assert.equal(c.category, "Platos");
});

test("El menu vacio no selecciona ninguna categoria", async () => {
  const { c } = entorno();

  c.api.getMenu = async () => [];

  await c.loadMenu();

  assert.deepEqual(c.products, []);
  assert.equal(c.category, null);
});

test("Los productos sin categoria se agrupan en Menu", async () => {
  const { c } = entorno();

  c.api.getMenu = async () => [{
    id: 1,
    nombre: "Plato",
    precio: 20
  }];

  await c.loadMenu();

  assert.equal(c.category, "Menú");
});

test("Elimina productos agotados y avisa al comensal", async () => {
  const { c, llamadas } = entorno();

  c.cart.set(1, 2);
  c.cart.set(3, 1);

  await c.loadMenu();

  assert.equal(c.cart.get(1), 2);
  assert.equal(c.cart.get(3), 0);

  const menu = llamadas.find(x => x[0] === "menu");

  assert.match(menu[1].error, /ya no están disponibles/);
});

test("Cargar el menu cierra el resumen y el detalle", async () => {
  const { c } = entorno();

  c.summaryOpen = true;
  c.detailId = "1";

  await c.loadMenu();

  assert.equal(c.summaryOpen, false);
  assert.equal(c.detailId, null);
});

test("Un fallo del menu ofrece una opcion de reintento", async () => {
  const { c, llamadas } = entorno();

  c.api.getMenu = async () => {
    throw new Error("Sin conexion");
  };

  await c.loadMenu();

  const error = llamadas.find(x => x[0] === "state");

  assert.equal(error[1], "No se pudo cargar el menú");
  assert.equal(error[2], "Sin conexion");
  assert.equal(error[3], true);
});

test("Muestra los datos actuales del carrito y del comensal", () => {
  const { c, llamadas } = entorno();

  c.showMenu("Aviso de prueba");

  const menu = llamadas.find(x => x[0] === "menu")[1];

  assert.equal(menu.table.nombre, "Mesa 05");
  assert.equal(menu.guest.id, 10);
  assert.equal(menu.cart, c.cart);
  assert.equal(menu.error, "Aviso de prueba");
});

test("El resumen abierto recibe el foco correspondiente", () => {
  const { c, llamadas } = entorno();

  c.summaryOpen = true;

  c.showMenu();

  assert.ok(llamadas.some(x =>
    x[0] === "focus" && x[1] === ".sheet-close"
  ));
});

test("El detalle muestra el producto y la cantidad seleccionada", async () => {
  const { c, llamadas } = entorno();

  await c.loadMenu();

  c.detailId = "1";
  c.cart.set(1, 3);

  c.showDetail();

  const detalle = llamadas.find(x => x[0] === "detail");

  assert.equal(detalle[2].id, 1);
  assert.equal(detalle[3], 3);
});

test("Un detalle inexistente devuelve al menu", () => {
  const { c, llamadas } = entorno();

  c.detailId = "999";

  c.showDetail();

  assert.equal(c.detailId, null);
  assert.ok(llamadas.some(x => x[0] === "menu"));
});

test("Cerrar el resumen restaura el foco del boton", () => {
  const { c, llamadas } = entorno();

  c.summaryOpen = true;

  c.closeSummary();

  assert.equal(c.summaryOpen, false);
  assert.ok(llamadas.some(x => x[0] === "closeSummary"));

  assert.ok(llamadas.some(x =>
    x[0] === "focus" &&
    x[1] === '[data-action="open-summary"]'
  ));
});
