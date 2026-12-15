import test from "node:test";
import assert from "node:assert/strict";
import { validarPedido } from "../comensal/codigo/dominio/modelos/Validaciones.js";
for (const estado of ["pendiente", "en_preparacion", "listo", "recogido", "entregado", "cancelado"]) {
  test(`conserva estado ${estado} e identificadores del detalle`, () => {
    const pedido = validarPedido({ id: 1, total: "52", detalles: [{ detalleId: 7, productoId: 2, nombre: "Pique", cantidad: "1", precio: "52", subtotal: "52", estado }] });
    assert.equal(pedido.detalles[0].estado, estado);
    assert.equal(pedido.detalles[0].detalleId, 7);
    assert.equal(pedido.detalles[0].productoId, 2);
    assert.equal(pedido.detalles[0].subtotal, 52);
  });
}
