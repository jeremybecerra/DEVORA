import test from "node:test";
import assert from "node:assert/strict";

import { AplicacionComensal } from "../comensal/codigo/presentacion/controladores/AplicacionComensal.js";
import { RepositorioComensalHttp } from "../comensal/codigo/infraestructura/repositorios/RepositorioComensalHttp.js";

function navegador(datos = {}, mesa = "05") {
  const anteriores = {
    document: globalThis.document,
    location: globalThis.location,
    sessionStorage: globalThis.sessionStorage
  };

  const eventos = {};
  const eventosMesero = {};

  const root = {
    innerHTML: "",
    addEventListener(nombre, funcion) {
      eventos[nombre] = funcion;
    },
    focus() {}
  };

  const header = {
    hidden: false,
    textContent: ""
  };

  const mesero = {
    hidden: false,
    addEventListener(nombre, funcion) {
      eventosMesero[nombre] = funcion;
    }
  };

  globalThis.document = {
    querySelector(selector) {
      return {
        "#app": root,
        "#header-table": header,
        "#call-waiter": mesero
      }[selector] || null;
    }
  };

  globalThis.location = {
    search: `?mesa=${mesa}`,
    pathname: "/",
    href: `http://localhost/?mesa=${mesa}`
  };

  const memoria = new Map([
    [`devora:comensal:api:${mesa}`, JSON.stringify(datos)]
  ]);

  globalThis.sessionStorage = {
    getItem: clave => memoria.get(clave),
    setItem: (clave, valor) => memoria.set(clave, valor),
    removeItem: clave => memoria.delete(clave)
  };

  return {
    eventos,
    eventosMesero,
    memoria,

    restaurar() {
      for (const [clave, valor] of Object.entries(anteriores)) {
        if (valor === undefined) delete globalThis[clave];
        else globalThis[clave] = valor;
      }
    }
  };
}

test("La aplicacion inicializa correctamente una nueva sesion", () => {
  const n = navegador();

  try {
    const app = new AplicacionComensal();

    assert.equal(app.tableId, "05");
    assert.equal(app.storageKey, "devora:comensal:api:05");
    assert.ok(app.api instanceof RepositorioComensalHttp);

    assert.equal(app.guest, null);
    assert.equal(app.order, null);
    assert.equal(app.payment, null);
    assert.equal(app.checkout, null);
    assert.equal(app.cuentaIndividual, null);
    assert.equal(app.operacionPedidoPendiente, null);

    assert.equal(app.busy, false);
    assert.equal(app.summaryOpen, false);
    assert.equal(app.detailId, null);
    assert.equal(app.category, null);

    assert.equal(app.cart.empty(), true);
    assert.deepEqual(app.products, []);

    assert.equal(app.seguimientoPedidos, null);
    assert.equal(app.temporizadorSeguimiento, null);
    assert.equal(app.consultandoSeguimiento, false);
  } finally {
    n.restaurar();
  }
});

test("La aplicacion recupera el carrito y la autenticacion", () => {
  const n = navegador({
    guest: {
      id: 10,
      nombre: "Alejandra",
      token: "token-prueba"
    },
    cart: { 2: 3 },
    order: { id: 15, total: 156 }
  });

  try {
    const app = new AplicacionComensal();

    assert.equal(app.guest.id, 10);
    assert.equal(app.cart.get(2), 3);
    assert.equal(app.order.id, 15);
    assert.equal(app.api.cliente.token, "token-prueba");
  } finally {
    n.restaurar();
  }
});

test("La aplicacion recupera una operacion pendiente", () => {
  const pendiente = {
    clave: "clave-prueba",
    tipo: "crear"
  };

  const n = navegador({
    operacionPedidoPendiente: pendiente
  });

  try {
    const app = new AplicacionComensal();

    assert.deepEqual(
      app.operacionPedidoPendiente,
      pendiente
    );
  } finally {
    n.restaurar();
  }
});

test("La aplicacion recupera informacion de pago almacenada", () => {
  const pago = {
    id: 8,
    estado: "pendiente_pago",
    metodo: "qr"
  };

  const n = navegador({ payment: pago });

  try {
    const app = new AplicacionComensal();
    assert.deepEqual(app.payment, pago);
  } finally {
    n.restaurar();
  }
});

test("Cada mesa dispone de una clave de almacenamiento independiente", () => {
  const n = navegador({}, "07");

  try {
    const app = new AplicacionComensal();

    assert.equal(app.tableId, "07");
    assert.equal(app.storageKey, "devora:comensal:api:07");
  } finally {
    n.restaurar();
  }
});

test("La aplicacion conecta los eventos con sus controladores", () => {
  const n = navegador();

  try {
    const app = new AplicacionComensal();
    const llamadas = [];
    const evento = { prueba: true };

    app.onClick = e => llamadas.push(["click", e]);
    app.onSubmit = e => llamadas.push(["submit", e]);
    app.onInput = e => llamadas.push(["input", e]);
    app.onKeydown = e => llamadas.push(["keydown", e]);

    n.eventos.click(evento);
    n.eventos.submit(evento);
    n.eventos.input(evento);
    n.eventos.keydown(evento);
    n.eventosMesero.click(evento);

    assert.deepEqual(
      llamadas.map(x => x[0]),
      ["click", "submit", "input", "keydown", "click"]
    );

    assert.ok(llamadas.every(x => x[1] === evento));
  } finally {
    n.restaurar();
  }
});

test("La aplicacion compone los controladores especializados", () => {
  const n = navegador();

  try {
    const app = new AplicacionComensal();

    for (const metodo of [
      "init",
      "loadMenu",
      "showMenu",
      "onClick",
      "confirm",
      "openPayment",
      "actualizarSeguimiento",
      "saveSession"
    ]) {
      assert.equal(typeof app[metodo], "function");
    }
  } finally {
    n.restaurar();
  }
});
