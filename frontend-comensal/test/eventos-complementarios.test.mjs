import test from "node:test";
import assert from "node:assert/strict";

import { ControladorEventos } from "../comensal/codigo/presentacion/controladores/ControladorEventos.js";
import { CarritoCompras } from "../comensal/codigo/dominio/modelos/CarritoCompras.js";
import { CalculadoraCuenta } from "../comensal/codigo/dominio/modelos/CalculadoraCuenta.js";

function click(action, datos = {}) {
  return {
    target: {
      closest() {
        return { dataset: { action, ...datos } };
      }
    }
  };
}

test("El estado global informa errores y puede limpiarse", () => {
  const c = new ControladorEventos();
  const anterior = globalThis.document;

  const elemento = {
    textContent: "",
    hidden: true,
    error: false,

    classList: {
      toggle(nombre, activo) {
        elemento.error = activo;
      }
    }
  };

  globalThis.document = {
    querySelector: () => elemento
  };

  try {
    c.status("Sin conexion", true);

    assert.equal(elemento.hidden, false);
    assert.equal(elemento.error, true);
    assert.equal(elemento.textContent, "Sin conexion");

    c.status("");

    assert.equal(elemento.hidden, true);
  } finally {
    clearTimeout(c.statusTimer);

    if (anterior === undefined) delete globalThis.document;
    else globalThis.document = anterior;
  }
});

test("El campo de propina actualiza los importes de pago", () => {
  const c = new ControladorEventos();
  const nodos = new Map();

  c.checkout = new CalculadoraCuenta(52);

  c.view = {
    root: {
      querySelector(selector) {
        if (!nodos.has(selector)) nodos.set(selector, {});
        return nodos.get(selector);
      }
    }
  };

  const campo = {
    id: "tip-input",
    value: "5",
    setAttribute(nombre, valor) {
      this[nombre] = valor;
    }
  };

  c.onInput({ target: campo });

  assert.equal(c.checkout.total(), 57);

  assert.match(
    nodos.get("#pay-total").textContent,
    /57,00/
  );

  assert.equal(campo["aria-invalid"], "false");

  campo.value = "incorrecto";

  c.onInput({ target: campo });

  assert.equal(campo["aria-invalid"], "true");

  assert.equal(
    nodos.get('[data-action="pay"]').disabled,
    true
  );
});

test("El teclado mantiene el foco dentro del resumen", () => {
  const c = new ControladorEventos();
  const anterior = globalThis.document;

  let destino = "";

  const primero = {
    focus() { destino = "primero"; }
  };

  const ultimo = {
    focus() { destino = "ultimo"; }
  };

  c.summaryOpen = true;

  c.view = {
    root: {
      querySelectorAll: () => [primero, ultimo]
    }
  };

  globalThis.document = { activeElement: ultimo };

  try {
    c.onKeydown({
      key: "Tab",
      shiftKey: false,
      preventDefault() {}
    });

    assert.equal(destino, "primero");

    globalThis.document.activeElement = primero;

    c.onKeydown({
      key: "Tab",
      shiftKey: true,
      preventDefault() {}
    });

    assert.equal(destino, "ultimo");
  } finally {
    if (anterior === undefined) delete globalThis.document;
    else globalThis.document = anterior;
  }
});

test("El teclado tolera un resumen sin botones disponibles", () => {
  const c = new ControladorEventos();

  c.summaryOpen = true;

  c.view = {
    root: {
      querySelectorAll: () => []
    }
  };

  assert.doesNotThrow(() => c.onKeydown({ key: "Tab" }));
  assert.doesNotThrow(() => c.onKeydown({ key: "Enter" }));
});

test("La seleccion de cantidades conserva el carrito y el foco", async () => {
  const c = new ControladorEventos();
  const cssAnterior = globalThis.CSS;

  globalThis.CSS = { escape: valor => String(valor) };

  const cambios = [];

  Object.assign(c, {
    busy: false,
    detailId: null,
    cart: new CarritoCompras(),
    products: [{ id: 2, disponible: true, precio: 52 }],
    saveSession() { cambios.push("guardado"); },
    view: {
      root: {
        querySelector() {
          return { focus() {} };
        }
      },
      updateCart(boton, producto, cantidad) {
        cambios.push(cantidad);
      },
      updateDetailQty(producto, cantidad) {
        cambios.push(cantidad);
      }
    }
  });

  try {
    await c.onClick(click("plus", { id: "2" }));
    assert.equal(c.cart.get(2), 1);

    c.detailId = "2";

    await c.onClick(click("plus", { id: "2" }));
    assert.equal(c.cart.get(2), 2);

    await c.onClick(click("minus", { id: "2" }));
    await c.onClick(click("minus", { id: "2" }));

    assert.equal(c.cart.get(2), 0);
    assert.ok(cambios.includes("guardado"));
  } finally {
    if (cssAnterior === undefined) delete globalThis.CSS;
    else globalThis.CSS = cssAnterior;
  }
});

test("Volver al menu recupera el foco del producto", async () => {
  const c = new ControladorEventos();
  const anterior = globalThis.CSS;

  globalThis.CSS = { escape: valor => String(valor) };

  let foco = false;

  Object.assign(c, {
    detailId: "2",
    busy: false,
    showMenu() {},
    view: {
      root: {
        querySelector() {
          return {
            focus() { foco = true; }
          };
        }
      }
    }
  });

  try {
    await c.onClick(click("back-menu"));

    assert.equal(c.detailId, null);
    assert.equal(foco, true);
  } finally {
    if (anterior === undefined) delete globalThis.CSS;
    else globalThis.CSS = anterior;
  }
});

test("La accion de inicio redirige a la pagina principal", async () => {
  const c = new ControladorEventos();
  const anterior = globalThis.location;

  let destino = "";

  globalThis.location = {
    assign(ruta) { destino = ruta; }
  };

  try {
    await c.onClick(click("home"));
    assert.equal(destino, "/");
  } finally {
    if (anterior === undefined) delete globalThis.location;
    else globalThis.location = anterior;
  }
});
