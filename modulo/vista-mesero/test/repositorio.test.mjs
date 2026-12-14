import test from "node:test";
import assert from "node:assert/strict";

import {
    ClienteHttp
} from "../codigo/infraestructura/comunicacion/ClienteHttp.js";

import {
    RepositorioMeseroHttp
} from "../codigo/infraestructura/repositorios/RepositorioMeseroHttp.js";

import {
    IRepositorioMesero
} from "../codigo/dominio/contratos/IRepositorioMesero.js";


// Servidor controlado para pruebas unitarias.
// No modifica el backend ni la base de datos.

function crearEntorno(datos = {}, status = 200) {

    const llamadas = [];

    const fetcher = async (url, opciones) => {

        llamadas.push({
            url,
            ...opciones
        });

        return {
            ok: status >= 200 && status < 300,
            status,
            json: async () => datos
        };

    };

    const cliente = new ClienteHttp(
        "http://localhost:3000/api",
        fetcher
    );

    const repositorio =
        new RepositorioMeseroHttp(cliente);

    return {
        llamadas,
        cliente,
        repositorio
    };

}


// 1. Patrón Repository

test("el repositorio implementa IRepositorioMesero", () => {

    const { repositorio } = crearEntorno();

    assert.ok(
        repositorio instanceof IRepositorioMesero
    );

});


// 2. Inicio de sesión

test("envía correctamente usuario y contraseña", async () => {

    const { repositorio, llamadas } = crearEntorno({

        token: "token-prueba",
        rol: "mesero",
        nombre: "Mesero Piloto A",
        meseroId: 1001

    });

    await repositorio.login(
        "mesero.a",
        "demo-mesero"
    );

    assert.equal(
        llamadas[0].url,
        "http://localhost:3000/api/auth/login"
    );

    assert.equal(
        llamadas[0].method,
        "POST"
    );

    assert.deepEqual(
        JSON.parse(llamadas[0].body),
        {
            usuario: "mesero.a",
            clave: "demo-mesero"
        }
    );

});


// 3. Autenticación

test("conserva el token recibido al iniciar sesión", async () => {

    const { repositorio, cliente } = crearEntorno({

        token: "token-prueba",
        rol: "mesero"

    });

    await repositorio.login(
        "mesero.a",
        "demo-mesero"
    );

    assert.equal(
        cliente.token,
        "token-prueba"
    );

});


// 4. Restricción de roles

test("rechaza cuentas que no tienen el rol mesero", async () => {

    const { repositorio, cliente } = crearEntorno({

        token: "token-admin",
        rol: "admin"

    });

    await assert.rejects(
        () => repositorio.login("admin", "demo-admin"),
        /no tiene acceso/
    );

    assert.equal(
        cliente.token,
        null
    );

});


// 5. Envío del token

test("envía autenticación Bearer al consultar mesas", async () => {

    const { repositorio, llamadas } =
        crearEntorno([]);

    repositorio.setToken("token-mesero");

    await repositorio.obtenerMesas();

    assert.equal(
        llamadas[0].headers.Authorization,
        "Bearer token-mesero"
    );

});


// 6. Consulta de mesas asignadas

test("consulta únicamente el endpoint de mesas asignadas", async () => {

    const { repositorio, llamadas } =
        crearEntorno([]);

    await repositorio.obtenerMesas();

    assert.equal(
        llamadas[0].url,
        "http://localhost:3000/api/meseros/me/mesas"
    );

});


// 7. Consulta de platos listos

test("consulta los platos listos del mesero", async () => {

    const { repositorio, llamadas } =
        crearEntorno([]);

    await repositorio.obtenerPlatosListos();

    assert.equal(
        llamadas[0].url,
        "http://localhost:3000/api/meseros/me/platos-listos"
    );

});


// 8. Cuenta individual

test("consulta la cuenta del comensal solicitado", async () => {

    const { repositorio, llamadas } =
        crearEntorno({ total: 68 });

    const cuenta =
        await repositorio.obtenerCuenta(25);

    assert.equal(
        llamadas[0].url,
        "http://localhost:3000/api/comensales/25/cuenta"
    );

    assert.equal(
        cuenta.total,
        68
    );

});


// 9. Recogida de platos

test("registra correctamente la recogida de un plato", async () => {

    const { repositorio, llamadas } =
        crearEntorno({ estado: "recogido" });

    await repositorio.actualizarEntrega(
        10,
        "recogido"
    );

    assert.equal(
        llamadas[0].method,
        "PATCH"
    );

    assert.equal(
        llamadas[0].url,
        "http://localhost:3000/api/meseros/detalles/10/entrega"
    );

    assert.deepEqual(
        JSON.parse(llamadas[0].body),
        { estado: "recogido" }
    );

});


// 10. Entrega de platos

test("registra correctamente la entrega de un plato", async () => {

    const { repositorio, llamadas } =
        crearEntorno({ estado: "entregado" });

    await repositorio.actualizarEntrega(
        10,
        "entregado"
    );

    assert.deepEqual(
        JSON.parse(llamadas[0].body),
        { estado: "entregado" }
    );

});


// 11. Estado inválido

test("impide enviar un estado de entrega inválido", () => {

    const { repositorio, llamadas } =
        crearEntorno();

    assert.throws(

        () => repositorio.actualizarEntrega(
            10,
            "cancelado"
        ),

        /Estado de entrega inválido/

    );

    assert.equal(
        llamadas.length,
        0
    );

});


// 12. Pago simulado

test("registra únicamente un pago simulado", async () => {

    const { repositorio, llamadas } =
        crearEntorno({ simulado: true });

    const resultado =
        await repositorio.registrarPagoDemo(25);

    assert.equal(
        llamadas[0].url,
        "http://localhost:3000/api/meseros/comensales/25/pago-demo"
    );

    assert.equal(
        llamadas[0].method,
        "PATCH"
    );

    assert.deepEqual(
        JSON.parse(llamadas[0].body),
        { estado: "registrado_demo" }
    );

    assert.equal(
        resultado.simulado,
        true
    );

});


// 13. Sesión inválida

test("reconoce una respuesta 401 del servidor", async () => {

    const { repositorio } = crearEntorno({

        mensaje: "Sesión expirada",
        codigo: "NO_AUTORIZADO"

    }, 401);

    await assert.rejects(

        () => repositorio.obtenerMesas(),

        error => error.status === 401

    );

});


// 14. Acceso prohibido

test("reconoce una respuesta 403 del servidor", async () => {

    const { repositorio } = crearEntorno({

        mensaje: "Acceso prohibido"

    }, 403);

    await assert.rejects(

        () => repositorio.obtenerCuenta(99),

        error => error.status === 403

    );

});


// 15. Error de conexión

test("maneja la pérdida de conexión con el backend", async () => {

    const cliente = new ClienteHttp(

        "http://localhost:3000/api",

        async () => {
            throw new Error("Network error");
        }

    );

    const repositorio =
        new RepositorioMeseroHttp(cliente);

    await assert.rejects(

        () => repositorio.obtenerMesas(),

        /No se pudo conectar con el servidor/

    );

});


// 16. Cierre de sesión

test("elimina el token al cerrar sesión", async () => {

    const { repositorio, llamadas } =
        crearEntorno([]);

    repositorio.setToken("token-prueba");

    repositorio.setToken(null);

    await repositorio.obtenerMesas();

    assert.equal(
        llamadas[0].headers.Authorization,
        undefined
    );

});