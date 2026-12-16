import test from "node:test";
import assert from "node:assert/strict";

import { VistaAcceso } from "../comensal/interfaz/vistas/VistaAcceso.js";
import { VistaBase } from "../comensal/interfaz/vistas/VistaBase.js";
import { VistaPagos } from "../comensal/interfaz/vistas/VistaPagos.js";

import {
  escape,
  formatearDinero,
  timeText,
  label,
  qrImage
} from "../comensal/interfaz/vistas/UtilidadesVista.js";

function entornoAcceso() {
  const vista = new VistaAcceso();

  const registro = {
    html: "",
    foco: false,
    mesa: undefined
  };

  vista.render = html => registro.html = html;
  vista.setTable = mesa => registro.mesa = mesa;

  vista.root = {
    querySelector() {
      return {
        focus() {
          registro.foco = true;
        }
      };
    }
  };

  return { vista, registro };
}

test("La pantalla inicial permite acceder por QR", () => {
  const { vista, registro } = entornoAcceso();

  vista.home();

  assert.equal(registro.mesa, null);
  assert.match(registro.html, /código QR/);
});

test("El acceso solicita nombre para identificar al comensal", () => {
  const { vista, registro } = entornoAcceso();

  vista.name({ nombre: "Mesa 05" }, "Alejandra");

  assert.match(registro.html, /Mesa 05/);
  assert.match(registro.html, /Alejandra/);
  assert.match(registro.html, /name-form/);
  assert.equal(registro.foco, true);
});

test("El acceso informa nombres invalidos", () => {
  const { vista, registro } = entornoAcceso();

  vista.name({ nombre: "Mesa 05" }, "A", "Nombre invalido");

  assert.match(registro.html, /aria-invalid="true"/);
  assert.match(registro.html, /Nombre invalido/);
});

test("El acceso deshabilita el formulario mientras guarda", () => {
  const { vista, registro } = entornoAcceso();

  vista.name({ nombre: "Mesa 05" }, "Alejandra", "", true);

  assert.match(registro.html, /Guardando/);
  assert.match(registro.html, /disabled/);
  assert.equal(registro.foco, false);
});

test("El acceso escapa etiquetas HTML introducidas por el usuario", () => {
  const { vista, registro } = entornoAcceso();

  vista.name({ nombre: "Mesa 05" }, "<script>");

  assert.doesNotMatch(registro.html, /<script>/);
  assert.match(registro.html, /&lt;script&gt;/);
});

function entornoBase() {
  const root = {
    innerHTML: "",
    focused: false,

    focus() {
      this.focused = true;
    }
  };

  const tag = {
    hidden: false,
    textContent: ""
  };

  const vista = new VistaBase(root, tag);

  return { vista, root, tag };
}

test("Vista base muestra y oculta la identificacion de mesa", () => {
  const { vista, tag } = entornoBase();

  vista.waiterButton = { hidden: true };

  vista.setTable({ nombre: "Mesa 05" });

  assert.equal(tag.hidden, false);
  assert.equal(tag.textContent, "Mesa 05");
  assert.equal(vista.waiterButton.hidden, false);

  vista.setTable(null);

  assert.equal(tag.hidden, true);
  assert.equal(vista.waiterButton.hidden, true);
  assert.equal(tag.textContent, "");
});

test("Vista base renderiza contenido y administra el foco", () => {
  const { vista, root } = entornoBase();

  vista.render("<p>DEVORA</p>", true);

  assert.equal(root.innerHTML, "<p>DEVORA</p>");
  assert.equal(root.focused, true);
});

test("Vista base informa que la aplicacion esta cargando", () => {
  const { vista, root } = entornoBase();

  vista.loading("Consultando mesa");

  assert.match(root.innerHTML, /role="status"/);
  assert.match(root.innerHTML, /Consultando mesa/);
});

test("Vista base permite reintentar despues de un error", () => {
  const { vista, root } = entornoBase();

  vista.state("Sin conexion", "Intenta nuevamente", true);

  assert.match(root.innerHTML, /Sin conexion/);
  assert.match(root.innerHTML, /data-action="retry"/);
});

test("Vista base distingue errores sin reintento", () => {
  const { vista, root } = entornoBase();

  vista.state("Mesa cerrada", "Consulta al personal");

  assert.doesNotMatch(root.innerHTML, /data-action="retry"/);
});

test("Las utilidades escapan caracteres especiales", () => {
  assert.equal(
    escape(`<a>&"'`),
    "&lt;a&gt;&amp;&quot;&#39;"
  );

  assert.equal(escape(null), "");
});

test("El formato monetario conserva dos decimales", () => {
  assert.equal(formatearDinero(52.5), "Bs 52,50");
  assert.equal(formatearDinero(null), "Bs 0,00");
});

test("El tiempo estimado contempla informacion no disponible", () => {
  assert.equal(timeText({ tiempoEstimado: 15 }), "Aprox. 15 min");
  assert.equal(timeText({}), "Tiempo por confirmar");
});

test("Los estados desconocidos conservan una etiqueta util", () => {
  assert.equal(label("entregado"), "Entregado");
  assert.equal(label("desconocido"), "desconocido");
  assert.equal(label(null), "Registrado");
});

test("El QR acepta imagenes HTTPS y datos PNG", () => {
  assert.equal(
    qrImage("https://example.com/qr.png"),
    "https://example.com/qr.png"
  );

  assert.equal(
    qrImage("data:image/png;base64,AAAA"),
    "data:image/png;base64,AAAA"
  );
});

test("El QR acepta HTTP solamente en servidores locales", () => {
  assert.equal(
    qrImage("http://localhost/qr.png"),
    "http://localhost/qr.png"
  );

  assert.equal(
    qrImage("http://127.0.0.1/qr.png"),
    "http://127.0.0.1/qr.png"
  );

  assert.equal(qrImage("http://example.com/qr.png"), null);
});

test("El QR rechaza contenido inseguro o invalido", () => {
  assert.equal(qrImage("javascript:alert(1)"), null);
  assert.equal(qrImage(null), null);
  assert.equal(qrImage(123), null);
  assert.equal(qrImage("http://["), null);
});

test("La vista de pago muestra una imagen QR autorizada", () => {
  const vista = new VistaPagos();
  let html = "";

  vista.render = contenido => html = contenido;

  vista.pending(
    { nombre: "Mesa 05" },
    {
      metodo: "qr",
      qrUrl: "https://example.com/qr.png",
      totalPagar: 52,
      propina: 0
    }
  );

  assert.match(html, /Tu QR de pago/);
  assert.match(html, /qr-wrap/);
  assert.match(html, /https:\/\/example.com\/qr.png/);
});
