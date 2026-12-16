import test from "node:test";
import assert from "node:assert/strict";
import { VistaPagos } from "../comensal/interfaz/vistas/VistaPagos.js";
import { CalculadoraCuenta } from "../comensal/codigo/dominio/modelos/CalculadoraCuenta.js";

function entorno() {
  const vista = new VistaPagos();
  const resultado = { html: "", mesa: undefined };

  vista.render = html => resultado.html = html;
  vista.setTable = mesa => resultado.mesa = mesa;

  return {
    vista,
    resultado,
    mesa: { nombre: "Mesa 05" },
    pedido: { id: 15, total: 52 },
    cuenta: new CalculadoraCuenta(52)
  };
}

test("La pantalla de pago presenta efectivo y QR", () => {
  const e = entorno();
  e.vista.payment(e.mesa, e.pedido, e.cuenta);
  assert.match(e.resultado.html, /data-method="efectivo"/);
  assert.match(e.resultado.html, /data-method="qr"/);
});

for (const metodo of ["efectivo", "qr"]) {
  test(`Presenta el pago mediante ${metodo}`, () => {
    const e = entorno();
    e.cuenta.setMethod(metodo);
    e.vista.payment(e.mesa, e.pedido, e.cuenta);
    assert.match(e.resultado.html, /Propina para el mesero/);
    assert.match(e.resultado.html, /Total a pagar estimado/);
    assert.match(e.resultado.html, /52,00/);
    assert.match(e.resultado.html, /Pago aún no disponible/);
  });
}

test("La propina voluntaria se suma al total estimado", () => {
  const e = entorno();
  e.cuenta.setMethod("efectivo");
  e.cuenta.setTip("5,50");
  e.vista.payment(e.mesa, e.pedido, e.cuenta);
  assert.match(e.resultado.html, /5,50/);
  assert.match(e.resultado.html, /57,50/);
});

test("Una propina invalida deshabilita el boton de pago", () => {
  const e = entorno();
  e.cuenta.setMethod("qr");
  e.cuenta.setTip("incorrecto");
  e.vista.payment(e.mesa, e.pedido, e.cuenta);
  assert.match(e.resultado.html, /aria-invalid="true"/);
  assert.match(e.resultado.html, /data-action="pay"\s+disabled/);
});

test("Durante el procesamiento se deshabilitan controles", () => {
  const e = entorno();
  e.cuenta.setMethod("qr");
  e.vista.payment(e.mesa, e.pedido, e.cuenta, "", true);
  assert.match(e.resultado.html, /Procesando/);
  assert.match(e.resultado.html, /data-action="pay"\s+disabled/);
});

test("Los errores del pago se muestran de forma segura", () => {
  const e = entorno();
  e.vista.payment(e.mesa, e.pedido, e.cuenta, "<script>error</script>");
  assert.doesNotMatch(e.resultado.html, /<script>/);
  assert.match(e.resultado.html, /&lt;script&gt;/);
});

test("El modo demostracion no muestra el aviso de pago no disponible", () => {
  const e = entorno();
  e.cuenta.setMethod("qr");
  e.vista.payment(e.mesa, e.pedido, e.cuenta, "", false, true);
  assert.doesNotMatch(e.resultado.html, /Pago aún no disponible/);
});

test("El pago pendiente permite informar errores", () => {
  const e = entorno();
  e.vista.pending(e.mesa, {
    metodo: "qr",
    totalPagar: 57,
    propina: 5,
    qrUrl: null
  }, false, "Error de conexion");

  assert.match(e.resultado.html, /Error de conexion/);
  assert.match(e.resultado.html, /57,00/);
  assert.match(e.resultado.html, /52,00/);
});

test("La despedida del modo demo aclara que no hubo cobro", () => {
  const e = entorno();
  e.vista.thankYou(true, "qr");
  assert.equal(e.resultado.mesa, null);
  assert.match(e.resultado.html, /Gracias por tu visita/);
  assert.match(e.resultado.html, /No se realizó ningún cobro real/);
});

test("La despedida integrada no informa un pago simulado", () => {
  const e = entorno();
  e.vista.thankYou(false);
  assert.doesNotMatch(e.resultado.html, /Pago simulado/);
  assert.match(e.resultado.html, /data-action="home"/);
});
