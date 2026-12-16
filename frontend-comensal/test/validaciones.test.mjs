import test from "node:test";
import assert from "node:assert/strict";

import {
  obtenerMesaDesdeUrl,
  validarNombre,
  validarProductos,
  validarPedido,
  validarPago,
  esperaCobroEfectivo,
  esperaConfirmacionPagoDemo
} from "../comensal/codigo/dominio/modelos/Validaciones.js";

test("Obtiene la mesa desde los parametros de URL", () => {
  const anterior = globalThis.location;

  try {
    globalThis.location = {
      search: "?mesa=05",
      pathname: "/"
    };

    assert.equal(obtenerMesaDesdeUrl(), "05");
  } finally {
    if (anterior === undefined) delete globalThis.location;
    else globalThis.location = anterior;
  }
});

test("Obtiene la mesa desde la ruta alternativa", () => {
  const anterior = globalThis.location;

  try {
    globalThis.location = {
      search: "",
      pathname: "/mesa/06"
    };

    assert.equal(obtenerMesaDesdeUrl(), "06");
  } finally {
    if (anterior === undefined) delete globalThis.location;
    else globalThis.location = anterior;
  }
});

test("Una URL sin mesa devuelve una cadena vacia", () => {
  const anterior = globalThis.location;

  try {
    globalThis.location = { search: "", pathname: "/" };
    assert.equal(obtenerMesaDesdeUrl(), "");
  } finally {
    if (anterior === undefined) delete globalThis.location;
    else globalThis.location = anterior;
  }
});

test("Rechaza nombres que superan los 40 caracteres", () => {
  assert.ok(validarNombre("A".repeat(41)).error);
});

test("Normaliza nombres con espacios innecesarios", () => {
  assert.deepEqual(validarNombre("  Alejandra   Sejas  "), {
    name: "Alejandra Sejas"
  });
});

test("Rechaza un menu que no contiene un arreglo", () => {
  assert.throws(() => validarProductos(null), /menú inválido/);
});

test("Normaliza los datos de los productos", () => {
  const productos = validarProductos([{
    id: 2,
    nombre: "Pique",
    precio: "52",
    ingredientes: ["Carne", "", 123],
    tiempoEstimado: 15,
    imagenUrl: "https://example.com/foto.jpg"
  }]);

  assert.equal(productos[0].precio, 52);
  assert.equal(productos[0].disponible, true);
  assert.deepEqual(productos[0].ingredientes, ["Carne"]);
  assert.equal(productos[0].tiempoEstimado, 15);
  assert.match(productos[0].imagenUrl, /^https:/);
});

test("Conserva la disponibilidad negativa del producto", () => {
  const [p] = validarProductos([{
    id: 1,
    nombre: "Plato",
    precio: 25,
    disponible: false,
    tiempoEstimado: 80
  }]);

  assert.equal(p.disponible, false);
  assert.equal(p.tiempoEstimado, null);
});

test("Rechaza productos con precios negativos", () => {
  assert.throws(() => validarProductos([{
    id: 1, nombre: "Plato", precio: -10
  }]), /datos incompletos/);
});

test("Rechaza productos sin identificador", () => {
  assert.throws(() => validarProductos([{
    nombre: "Plato", precio: 10
  }]), /datos incompletos/);
});

test("Rechaza imagenes con protocolos no autorizados", () => {
  const [p] = validarProductos([{
    id: 1,
    nombre: "Plato",
    precio: 10,
    imagenUrl: "javascript:alert(1)"
  }]);

  assert.equal(p.imagenUrl, "");
});

test("Rechaza pedidos sin identificador y detalles", () => {
  assert.throws(() => validarPedido({ total: 52 }), /identificador/);
});

test("Rechaza pedidos con detalles invalidos", () => {
  assert.throws(() => validarPedido({
    id: 15,
    total: 52,
    detalles: [{
      nombre: "Plato",
      cantidad: 0,
      precio: 52,
      subtotal: 52
    }]
  }), /detalle de pedido incompleto/);
});

test("Normaliza los importes de una respuesta de pago", () => {
  const pago = validarPago({
    id: 1,
    metodo: "qr",
    estado: "pendiente_pago",
    propina: "5",
    totalPagar: "57"
  });

  assert.equal(pago.propina, 5);
  assert.equal(pago.totalPagar, 57);
});

test("Rechaza modalidades de pago desconocidas", () => {
  assert.throws(() => validarPago({
    id: 1,
    metodo: "tarjeta",
    estado: "pagado",
    propina: 0,
    totalPagar: 52
  }), /pago incompleto/);
});

test("Rechaza propinas negativas devueltas por el servidor", () => {
  assert.throws(() => validarPago({
    id: 1,
    metodo: "qr",
    estado: "pagado",
    propina: -5,
    totalPagar: 52
  }), /pago incompleto/);
});

test("El efectivo conserva la espera inicial de 20 segundos", () => {
  assert.equal(esperaCobroEfectivo(null), 20000);
  assert.equal(esperaCobroEfectivo({ solicitadoEn: 1000 }, 6000), 15000);
  assert.equal(esperaCobroEfectivo({ solicitadoEn: 1000 }, 25000), 0);
});

test("La simulacion recupera tiempos sin una fecha valida", () => {
  assert.equal(esperaConfirmacionPagoDemo({ metodo: "qr" }), 10000);
  assert.equal(esperaConfirmacionPagoDemo({ metodo: "efectivo" }), 20000);
});
