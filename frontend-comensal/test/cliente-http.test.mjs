import test from "node:test";
import assert from "node:assert/strict";
import { ClienteHttp, ErrorComunicacionApi } from "../comensal/codigo/infraestructura/comunicacion/ClienteHttp.js";
import { config } from "../comensal/codigo/configuracion/Configuracion.js";

function entorno(datos = {}, status = 200) {
  const llamadas = [];

  const cliente = new ClienteHttp(
    "http://localhost/api/",
    config.routes,
    async (url, options) => {
      llamadas.push({ url, ...options });
      return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => datos
      };
    }
  );

  return { cliente, llamadas };
}

test("Normaliza la URL base y transmite encabezados JSON", async () => {
  const { cliente, llamadas } = entorno({ correcto: true });

  const resultado = await cliente.request("/prueba");

  assert.equal(resultado.correcto, true);
  assert.equal(llamadas[0].url, "http://localhost/api/prueba");
  assert.equal(llamadas[0].headers.Accept, "application/json");
});

test("Limpia espacios del token y permite eliminarlo", async () => {
  const { cliente, llamadas } = entorno();
  cliente.setToken(" token-prueba ");
  await cliente.request("/prueba");
  assert.equal(llamadas[0].headers.Authorization, "Bearer token-prueba");

  cliente.setToken(null);
  await cliente.request("/prueba");
  assert.equal(llamadas[1].headers.Authorization, undefined);
});

test("Un fallo de red genera un error de comunicacion", async () => {
  const { cliente } = entorno();
  cliente.fetcher = async () => {
    throw new Error("Red");
  };

  await assert.rejects(cliente.request("/prueba"), error =>
    error instanceof ErrorComunicacionApi && error.status === 0
  );
});

test("Rechaza respuestas JSON ilegibles", async () => {
  const { cliente } = entorno();

  cliente.fetcher = async () => ({
    status: 502,
    json: async () => {
      throw new Error("JSON incorrecto");
    }
  });

  await assert.rejects(cliente.request("/prueba"), error =>
    error.status === 502 && /no se puede leer/.test(error.message)
  );
});

for (const status of [400, 401, 403, 404, 409, 422, 500]) {
  test(`Traduce el error HTTP ${status}`, async () => {
    const { cliente } = entorno({}, status);

    await assert.rejects(cliente.request("/prueba"), error =>
      error instanceof ErrorComunicacionApi &&
      error.status === status &&
      error.message.length > 10
    );
  });
}

test("Conserva el mensaje y codigo de error del servidor", async () => {
  const { cliente } = entorno({
    mensaje: "Producto agotado",
    codigo: "AGOTADO"
  }, 409);

  await assert.rejects(cliente.request("/pedidos"), error =>
    error.status === 409 &&
    error.message === "Producto agotado" &&
    error.codigo === "AGOTADO"
  );
});

test("Una mesa inexistente devuelve null", async () => {
  const { cliente } = entorno({}, 404);
  assert.equal(await cliente.getMesa("05"), null);
});

test("Un error 500 de mesa no se oculta", async () => {
  const { cliente } = entorno({}, 500);
  await assert.rejects(cliente.getMesa("05"), error => error.status === 500);
});

test("Consulta una mesa mediante la ruta configurada", async () => {
  const { cliente, llamadas } = entorno({ id: "05" });
  await cliente.getMesa("05");
  assert.match(llamadas[0].url, /\/mesas\/05$/);
});

test("El menu debe recibirse como arreglo", async () => {
  const { cliente } = entorno([{ id: 1 }]);
  assert.deepEqual(await cliente.getMenu(), [{ id: 1 }]);
});

test("Rechaza un menu con formato incorrecto", async () => {
  const { cliente } = entorno({ productos: [] });
  await assert.rejects(cliente.getMenu(), /formato del menú/);
});

test("El registro conserva el token del comensal", async () => {
  const { cliente, llamadas } = entorno({ id: 10, token: "abc" });

  await cliente.registerGuest("05", "Alejandra");

  assert.deepEqual(JSON.parse(llamadas[0].body), {
    mesaId: "05",
    nombre: "Alejandra"
  });

  assert.equal(cliente.token, "abc");
});

test("Consulta el pedido existente", async () => {
  const { cliente, llamadas } = entorno();
  await cliente.getOrder(15);
  assert.match(llamadas[0].url, /\/pedidos\/15$/);
});

test("Consulta la cuenta individual del comensal", async () => {
  const { cliente, llamadas } = entorno();
  await cliente.getCuenta(10);
  assert.match(llamadas[0].url, /\/comensales\/10\/cuenta$/);
});

test("Actualiza la modalidad mediante PATCH", async () => {
  const { cliente, llamadas } = entorno();

  await cliente.actualizarModalidadPago(10, "qr_simulado");

  assert.equal(llamadas[0].method, "PATCH");
  assert.deepEqual(JSON.parse(llamadas[0].body), {
    modalidadPago: "qr_simulado"
  });
});

test("La llamada al mesero transmite la identificacion correcta", async () => {
  const { cliente, llamadas } = entorno();
  await cliente.callWaiter("05", 10);
  assert.deepEqual(JSON.parse(llamadas[0].body), { comensalId: 10 });
});

test("Solicita el pago con metodo y propina", async () => {
  const { cliente, llamadas } = entorno();
  await cliente.requestPayment(15, "efectivo", 5);

  assert.equal(llamadas[0].method, "POST");
  assert.deepEqual(JSON.parse(llamadas[0].body), {
    metodo: "efectivo",
    propina: 5
  });
});

test("Consulta el pago mediante su identificador", async () => {
  const { cliente, llamadas } = entorno();
  await cliente.getPayment(8);
  assert.match(llamadas[0].url, /\/pagos\/8$/);
});
