import test from "node:test";
import assert from "node:assert/strict";

import { VistaPedidos } from "../comensal/interfaz/vistas/VistaPedidos.js";

const mesa = { nombre: "Mesa 05" };
const comensal = { nombre: "Alejandra" };

function crearVista() {
  const vista = new VistaPedidos();
  const resultado = { html: "" };

  vista.render = (html) => {
    resultado.html = html;
  };

  return { vista, resultado };
}

function crearPedido(estado = "pendiente") {
  return {
    id: 15,
    fecha: "2026-12-14T12:00:00Z",
    total: 52,
    detalles: [
      {
        detalleId: 1,
        productoId: 2,
        nombre: "Pique macho",
        cantidad: 1,
        precio: 52,
        subtotal: 52,
        estado
      }
    ]
  };
}

// PRUEBA 01: Información del recibo individual.

test("El recibo muestra mesa, comensal, producto y total individual", () => {
  const { vista, resultado } = crearVista();

  vista.receipt(mesa, comensal, crearPedido(), false);

  assert.match(resultado.html, /Mesa 05/);
  assert.match(resultado.html, /Alejandra/);
  assert.match(resultado.html, /Pique macho/);
  assert.match(resultado.html, /Total individual/);
  assert.match(resultado.html, /52,00/);
  assert.match(resultado.html, /Pedido registrado/);
});

// PRUEBAS 02-07: Estados individuales de los platos.

const estados = [
  ["pendiente", "Pendiente"],
  ["en_preparacion", "En preparación"],
  ["listo", "Listo"],
  ["recogido", "En camino a tu mesa"],
  ["entregado", "Entregado"],
  ["cancelado", "Cancelado"]
];

for (const [estado, etiqueta] of estados) {
  test(`El recibo representa correctamente el estado ${estado}`, () => {
    const { vista, resultado } = crearVista();

    vista.receipt(
      mesa,
      comensal,
      crearPedido(estado),
      false
    );

    assert.match(
      resultado.html,
      new RegExp(etiqueta)
    );
  });
}

// PRUEBA 08: Consumo acumulado.

test("El recibo distingue varios pedidos del mismo comensal", () => {
  const { vista, resultado } = crearVista();

  const primero = crearPedido("entregado");

  const segundo = {
    id: 16,
    total: 12,
    detalles: [
      {
        nombre: "Limonada",
        cantidad: 1,
        precio: 12,
        subtotal: 12,
        estado: "pendiente"
      }
    ]
  };

  const cuenta = {
    ...primero,
    total: 64,
    pedidos: [primero, segundo]
  };

  vista.receipt(mesa, comensal, cuenta, false);

  assert.match(resultado.html, /Pedido #15/);
  assert.match(resultado.html, /Pedido #16/);
  assert.match(resultado.html, /Pique macho/);
  assert.match(resultado.html, /Limonada/);
  assert.match(resultado.html, /Entregado/);
  assert.match(resultado.html, /Pendiente/);
  assert.match(resultado.html, /64,00/);
});

// PRUEBA 09: Actualización en modo integrado.

test("El modo integrado permite actualizar el estado del pedido", () => {
  const { vista, resultado } = crearVista();

  vista.receipt(mesa, comensal, crearPedido(), false);

  assert.match(
    resultado.html,
    /data-action="refresh-order"/
  );
});

// PRUEBA 10: Diferencia entre simulación e integración.

test("El modo demostración no muestra seguimiento del servidor", () => {
  const { vista, resultado } = crearVista();

  vista.receipt(
    mesa,
    comensal,
    crearPedido("entregado"),
    true
  );

  assert.doesNotMatch(
    resultado.html,
    /data-action="refresh-order"/
  );

  assert.doesNotMatch(resultado.html, /Entregado/);
});

// PRUEBA 11: Fecha no disponible.

test("El recibo maneja una fecha inválida sin romper la interfaz", () => {
  const { vista, resultado } = crearVista();

  const pedido = {
    ...crearPedido(),
    fecha: "fecha-invalida"
  };

  vista.receipt(mesa, comensal, pedido, false);

  assert.match(resultado.html, /No indicada/);
});

// PRUEBA 12: Consumo confirmado y productos pendientes.

test("La confirmación de pago distingue productos aún no enviados", () => {
  const { vista, resultado } = crearVista();

  vista.confirmPay(mesa, crearPedido(), [
    {
      nombre: "Limonada",
      cantidad: 2,
      subtotal: 24
    }
  ]);

  assert.match(resultado.html, /Sin confirmar/);
  assert.match(resultado.html, /Limonada/);
  assert.match(resultado.html, /Consumo confirmado/);
  assert.match(resultado.html, /52,00/);
  assert.match(resultado.html, /24,00/);

  assert.match(
    resultado.html,
    /data-action="keep-selecting"/
  );

  assert.match(
    resultado.html,
    /data-action="discard-and-pay"/
  );
});

// PRUEBA 13: Protección del contenido HTML.

test("El recibo escapa contenido HTML ingresado por el usuario", () => {
  const { vista, resultado } = crearVista();

  vista.receipt(
    mesa,
    { nombre: "<script>alert(1)</script>" },
    crearPedido(),
    false
  );

  assert.doesNotMatch(
    resultado.html,
    /<script>alert/
  );

  assert.match(resultado.html, /&lt;script&gt;/);
});