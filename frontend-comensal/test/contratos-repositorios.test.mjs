import test from "node:test";
import assert from "node:assert/strict";

import { IRepositorioComensal } from "../comensal/codigo/dominio/contratos/IRepositorioComensal.js";
import { RepositorioComensalHttp } from "../comensal/codigo/infraestructura/repositorios/RepositorioComensalHttp.js";
import { RepositorioComensalSimulado } from "../comensal/codigo/infraestructura/repositorios/RepositorioComensalSimulado.js";
import { AlmacenamientoSesion } from "../comensal/codigo/infraestructura/almacenamiento/AlmacenamientoSesion.js";
import { IEstrategiaPago } from "../comensal/codigo/dominio/estrategias/IEstrategiaPago.js";
import { EstrategiaPagoEfectivo } from "../comensal/codigo/dominio/estrategias/EstrategiaPagoEfectivo.js";
import { EstrategiaPagoQR } from "../comensal/codigo/dominio/estrategias/EstrategiaPagoQR.js";
import { CarritoCompras } from "../comensal/codigo/dominio/modelos/CarritoCompras.js";

const metodos = {
  getMesa: ["05"],
  getMenu: [],
  registerGuest: ["05", "Alejandra"],
  createOrder: ["05", 10, [{ productoId: 2, cantidad: 1 }]],
  addItems: [15, [{ productoId: 2, cantidad: 1 }]],
  getOrder: [15],
  callWaiter: ["05", 10],
  getCuenta: [10],
  actualizarModalidadPago: [10, "efectivo"],
  requestPayment: [15, "qr", 5],
  getPayment: [8]
};

for (const metodo of Object.keys(metodos)) {
  test(`El contrato exige implementar ${metodo}`, () => {
    const contrato = new IRepositorioComensal();

    assert.throws(
      () => contrato[metodo](...metodos[metodo]),
      /Debe implementarse/
    );
  });
}

test("El contrato permite repositorios sin autenticacion", () => {
  const contrato = new IRepositorioComensal();
  assert.doesNotThrow(() => contrato.setToken(null));
});

function dependencia() {
  const llamadas = [];

  const servicio = new Proxy({}, {
    get(target, metodo) {
      return (...args) => {
        llamadas.push([metodo, ...args]);
        return { metodo, args };
      };
    }
  });

  return { servicio, llamadas };
}

for (const [metodo, args] of Object.entries(metodos)) {
  test(`Repositorio HTTP delega correctamente ${metodo}`, () => {
    const { servicio, llamadas } = dependencia();
    const repo = new RepositorioComensalHttp(servicio);

    const resultado = repo[metodo](...args);

    assert.equal(resultado.metodo, metodo);
    assert.equal(llamadas[0][0], metodo);

    assert.deepEqual(
      llamadas[0].slice(1, args.length + 1),
      args
    );
  });
}

test("Repositorio HTTP delega la autenticacion", () => {
  const { servicio, llamadas } = dependencia();
  const repo = new RepositorioComensalHttp(servicio);

  repo.setToken("token-prueba");

  assert.deepEqual(
    llamadas[0],
    ["setToken", "token-prueba"]
  );
});

const simulados = {
  getMesa: ["05"],
  getMenu: [],
  registerGuest: ["05", "Alejandra"],
  createOrder: ["05", 10, []],
  addItems: [15, []],
  requestPayment: [15, "qr", 5],
  getPayment: [8],
  getOrder: [15],
  callWaiter: ["05", 10],
  confirmDemoPayment: [8],
  endSession: [15, 8]
};

for (const [metodo, args] of Object.entries(simulados)) {
  test(`Repositorio simulado delega ${metodo}`, () => {
    const { servicio, llamadas } = dependencia();
    const repo = new RepositorioComensalSimulado(servicio);

    repo[metodo](...args);

    assert.deepEqual(
      llamadas[0],
      [metodo, ...args]
    );
  });
}

test("Almacenamiento conserva y recupera una sesion", () => {
  const datos = new Map();

  const memoria = {
    getItem: clave => datos.get(clave),
    setItem: (clave, valor) => datos.set(clave, valor),
    removeItem: clave => datos.delete(clave)
  };

  const almacenamiento = new AlmacenamientoSesion("mesa05", memoria);

  almacenamiento.guardar({
    name: "Alejandra",
    cart: { 2: 1 }
  });

  assert.deepEqual(almacenamiento.cargar(), {
    name: "Alejandra",
    cart: { 2: 1 }
  });

  almacenamiento.borrar();

  assert.deepEqual(almacenamiento.cargar(), {});
});

test("Almacenamiento recupera una sesion corrupta sin fallar", () => {
  const almacenamiento = new AlmacenamientoSesion("mesa05", {
    getItem: () => "{JSON incorrecto"
  });

  assert.deepEqual(almacenamiento.cargar(), {});
});

test("Almacenamiento tolera errores del navegador", () => {
  const almacenamiento = new AlmacenamientoSesion("mesa05", {
    getItem() { throw new Error("Bloqueado"); },
    setItem() { throw new Error("Bloqueado"); },
    removeItem() { throw new Error("Bloqueado"); }
  });

  assert.deepEqual(almacenamiento.cargar(), {});
  assert.doesNotThrow(() => almacenamiento.guardar({}));
  assert.doesNotThrow(() => almacenamiento.borrar());
});

test("Almacenamiento funciona sin sessionStorage disponible", () => {
  const almacenamiento = new AlmacenamientoSesion("mesa05", null);

  assert.deepEqual(almacenamiento.cargar(), {});
  assert.doesNotThrow(() => almacenamiento.guardar({}));
  assert.doesNotThrow(() => almacenamiento.borrar());
});

for (const propiedad of [
  "metodo",
  "etiqueta",
  "descripcion",
  "textoBoton"
]) {
  test(`La estrategia abstracta exige definir ${propiedad}`, () => {
    const estrategia = new IEstrategiaPago();

    assert.throws(
      () => estrategia[propiedad],
      /Debe definirse/
    );
  });
}

test("La estrategia de efectivo define toda su informacion", () => {
  const e = new EstrategiaPagoEfectivo();

  assert.equal(e.metodo, "efectivo");
  assert.equal(e.etiqueta, "Efectivo");
  assert.match(e.descripcion, /mesero/);
  assert.match(e.textoBoton, /efectivo/);
});

test("La estrategia QR define toda su informacion", () => {
  const e = new EstrategiaPagoQR();

  assert.equal(e.metodo, "qr");
  assert.equal(e.etiqueta, "QR");
  assert.match(e.descripcion, /QR/);
  assert.match(e.textoBoton, /QR/);
});

test("El carrito elimina productos que dejaron de estar disponibles", () => {
  const carrito = new CarritoCompras({
    1: 2,
    2: 3,
    3: 1
  });

  const eliminados = carrito.sync([
    { id: 1, disponible: true },
    { id: 2, disponible: false }
  ]);

  assert.equal(eliminados, 2);
  assert.deepEqual(carrito.snapshot(), { 1: 2 });
});

test("El carrito conserva los productos disponibles", () => {
  const carrito = new CarritoCompras({ 1: 2 });

  assert.equal(
    carrito.sync([{ id: 1, disponible: true }]),
    0
  );

  assert.equal(carrito.get(1), 2);
});

test("El carrito rechaza cantidades fuera del limite", () => {
  const carrito = new CarritoCompras();

  assert.equal(carrito.set(1, -1), false);
  assert.equal(carrito.set(1, 100), false);
  assert.equal(carrito.set(1, 1.5), false);
  assert.equal(carrito.empty(), true);
});

test("El carrito ignora cantidades almacenadas invalidas", () => {
  const carrito = new CarritoCompras({
    1: -2,
    2: 100,
    3: 1.5,
    4: 2
  });

  assert.deepEqual(carrito.snapshot(), { 4: 2 });
});
