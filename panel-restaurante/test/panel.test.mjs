import test from "node:test";
import assert from "node:assert/strict";
import { iniciarPanel } from "../js/app.js";

// Simulación de elementos HTML
function elemento(etiqueta = "div") {
    return {
        tagName: etiqueta.toUpperCase(),
        value: "",
        textContent: "",
        children: [],
        eventos: {},

        appendChild(hijo) {
            this.children.push(hijo);
        },

        replaceChildren(...hijos) {
            this.children = hijos;
        },

        addEventListener(evento, callback) {
            this.eventos[evento] = callback;
        }
    };
}

// Preparar un entorno independiente
async function preparar(respuestas, intervaloMs = 0) {
    const nombres = [
        "pedidos",
        "filtroMesa",
        "filtroEstado",
        "filtroFecha",
        "activos",
        "mesasActivas",
        "preparando",
        "listos",
        "mensaje",
        "estadoMesas",
        "actualizar"
    ];

    const ids = Object.fromEntries(
        nombres.map(id => [id, elemento()])
    );

    ids.filtroMesa.value = "todas";
    ids.filtroEstado.value = "todos";

    const peticiones = [];

    // Simular la API REST
    const fetchSimulado = async (url) => {
        const ruta = new URL(url, "http://localhost:3000");
        const clave = ruta.pathname + ruta.search;

        peticiones.push(clave);

        let resultado = respuestas[clave];
        if (typeof resultado === "function") resultado = await resultado();

        if (resultado instanceof Error) {
            throw resultado;
        }

        if (!resultado) {
            throw new Error(`Ruta no simulada: ${url}`);
        }

        return {
            ok: resultado.status === undefined
                || resultado.status < 400,
            status: resultado.status || 200,
            json: async () => resultado.datos
        };
    };

    // Inicializar los módulos reales con dependencias simuladas
    const detener = await iniciarPanel({
        intervaloMs,
        documento: {
            getElementById: id => ids[id],
            createElement: elemento
        },
        fetcher: fetchSimulado,
        logger: { error() {} }
    });

    return { ids, peticiones, detener };
}

// Datos de prueba
const mesas = {
    datos: [
        { id: "05", nombre: "Mesa 05" },
        { id: "06", nombre: "Mesa 06" }
    ]
};

const pedido = {
    id: 1,
    estado: "recibido",
    fecha: "2026-12-13T01:47:38.636Z",
    mesaId: "05",
    comensalNombre: "Jeremy",
    detalles: [
        { nombre: "Silpancho", cantidad: 2 }
    ],
    total: 70
};

// PRUEBA 1: obtener mesas
test("carga las mesas desde la API", async () => {
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [] }
    });

    assert.deepEqual(
        h.ids.filtroMesa.children.map(opcion => opcion.value),
        ["todas", "05", "06"]
    );
});

// PRUEBA 2: mostrar un pedido válido
test("muestra productos y total correctamente", async () => {
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [pedido] }
    });

    const celdas = h.ids.pedidos.children[0].children
        .map(celda => celda.textContent);

    assert.deepEqual(celdas, [
        "05",
        "Jeremy",
        "Silpancho x2",
        "Bs 70",
        "Recibido",
        "12/12/2026 21:47",
        "#1"
    ]);
});

// PRUEBA 3: filtrar por mesa
test("filtra los pedidos de la mesa 05", async () => {
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [] },
        "/api/pedidos?mesaId=05": { datos: [pedido] }
    });

    h.ids.filtroMesa.value = "05";
    await h.ids.filtroMesa.eventos.change();

    assert.ok(
        h.peticiones.includes("/api/pedidos?mesaId=05")
    );

    assert.equal(h.ids.pedidos.children.length, 1);
});

// PRUEBA 4: lista vacía
test("informa cuando no hay pedidos", async () => {
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [] }
    });

    assert.equal(
        h.ids.mensaje.textContent,
        "No hay pedidos para mostrar."
    );
});

// PRUEBA 5: error del servidor
test("muestra un mensaje cuando falla la API", async () => {
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { status: 500, datos: {} }
    });

    assert.equal(
        h.ids.mensaje.textContent,
        "No se pudieron cargar los pedidos."
    );
});

// PRUEBA 6: filtrar por estado
const pedidoListo = { ...pedido, id: 2, mesaId: "06", estado: "listo" };
test("filtra los pedidos por estado listo", async () => {
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [pedido, pedidoListo] },
        "/api/pedidos?estado=listo": { datos: [pedidoListo] }
    });
    h.ids.filtroEstado.value = "listo";
    await h.ids.filtroEstado.eventos.change();
    assert.equal(h.peticiones.at(-1), "/api/pedidos?estado=listo");
    assert.equal(h.ids.pedidos.children.length, 1);
    assert.equal(h.ids.pedidos.children[0].children[4].textContent, "Listo");
});

// PRUEBA 7: combinar mesa y estado
test("combina el filtro de mesa y estado", async () => {
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [pedido, pedidoListo] },
        "/api/pedidos?mesaId=05&estado=recibido": { datos: [pedido] }
    });
    h.ids.filtroMesa.value = "05";
    h.ids.filtroEstado.value = "recibido";
    await h.ids.filtroEstado.eventos.change();
    assert.equal(h.peticiones.at(-1), "/api/pedidos?mesaId=05&estado=recibido");
    assert.equal(h.ids.pedidos.children.length, 1);
    assert.equal(h.ids.pedidos.children[0].children[0].textContent, "05");
    assert.equal(h.ids.pedidos.children[0].children[4].textContent, "Recibido");
});

test("filtra por el día de Bolivia y permite limpiar la fecha", async () => {
    const otroDia = { ...pedido, id: 3, fecha: "2026-12-13T04:01:00Z" };
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [pedido, otroDia] }
    });
    h.ids.filtroFecha.value = "2026-12-12";
    await h.ids.filtroFecha.eventos.change();
    assert.equal(h.ids.pedidos.children.length, 1);
    assert.equal(h.ids.pedidos.children[0].children[6].textContent, "#1");
    h.ids.filtroFecha.value = "2026-12-13";
    await h.ids.filtroFecha.eventos.change();
    assert.equal(h.ids.pedidos.children[0].children[6].textContent, "#3");
    h.ids.filtroFecha.value = "";
    await h.ids.filtroFecha.eventos.change();
    assert.equal(h.ids.pedidos.children.length, 2);
});

test("combina los tres filtros y mantiene indicadores generales", async () => {
    const otroDia = { ...pedido, id: 3, fecha: "2026-12-13T04:01:00Z" };
    const entregado = { ...pedido, id: 4, estado: "entregado" };
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [pedido, otroDia, pedidoListo, entregado] },
        "/api/pedidos?mesaId=05&estado=recibido": { datos: [pedido, otroDia] }
    });
    h.ids.filtroMesa.value = "05";
    h.ids.filtroEstado.value = "recibido";
    h.ids.filtroFecha.value = "2026-12-12";
    await h.ids.filtroFecha.eventos.change();
    assert.equal(h.ids.pedidos.children.length, 1);
    assert.equal(h.ids.activos.textContent, "3");
    assert.equal(h.ids.mesasActivas.textContent, "2");
    assert.equal(h.ids.listos.textContent, "1");
    assert.equal(h.ids.preparando.textContent, "0");
});

test("muestra todos los estados y tolera fechas inválidas", async () => {
    const estados = ["recibido", "en_preparacion", "listo", "recogido", "entregado", "cancelado", "otro"];
    const pedidos = estados.map(estado => ({ ...pedido, estado, fecha: "incorrecta" }));
    const h = await preparar({ "/api/mesas": mesas, "/api/pedidos": { datos: pedidos } });
    assert.deepEqual(h.ids.pedidos.children.map(fila => fila.children[4].textContent),
        ["Recibido", "En preparación", "Listo", "Recogido", "Entregado", "Cancelado", "Estado desconocido"]);
    assert.equal(h.ids.pedidos.children[0].children[5].textContent, "Sin fecha");
    assert.equal(h.ids.preparando.textContent, "1");
});

test("actualizar manualmente reemplaza los pedidos sin duplicarlos", async () => {
    const respuestas = { "/api/mesas": mesas, "/api/pedidos": { datos: [pedido] } };
    const h = await preparar(respuestas);
    respuestas["/api/pedidos"] = { datos: [pedidoListo] };
    await h.ids.actualizar.eventos.click();
    assert.equal(h.ids.pedidos.children.length, 1);
    assert.equal(h.ids.pedidos.children[0].children[4].textContent, "Listo");
});

test("una respuesta antigua no reemplaza el último filtro", async () => {
    let responder;
    let aviso;
    const iniciada = new Promise(resolve => { aviso = resolve; });
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": { datos: [pedido, pedidoListo] },
        "/api/pedidos?estado=recibido": () => {
            aviso();
            return new Promise(resolve => { responder = resolve; });
        },
        "/api/pedidos?estado=listo": { datos: [pedidoListo] }
    });
    h.ids.filtroEstado.value = "recibido";
    const anterior = h.ids.filtroEstado.eventos.change();
    await iniciada;
    h.ids.filtroEstado.value = "listo";
    await h.ids.filtroEstado.eventos.change();
    responder({ datos: [pedido] });
    await anterior;
    assert.equal(h.ids.pedidos.children[0].children[4].textContent, "Listo");
});

test("el temporizador actualiza la tabla automáticamente", { timeout: 2000 }, async () => {
    let llamadas = 0;
    let avisar;
    const segundaConsulta = new Promise(resolve => { avisar = resolve; });
    const h = await preparar({
        "/api/mesas": mesas,
        "/api/pedidos": () => {
            llamadas++;
            if (llamadas > 1) {
                setImmediate(avisar);
                return { datos: [pedidoListo] };
            }
            return { datos: [pedido] };
        }
    }, 10);
    try {
        await segundaConsulta;
        assert.equal(h.ids.pedidos.children.length, 1);
        assert.equal(h.ids.pedidos.children[0].children[4].textContent, "Listo");
    } finally {
        h.detener();
    }
});

test("un error de actualización no deja indicadores presentados como vigentes", async () => {
    const respuestas = { "/api/mesas": mesas, "/api/pedidos": { datos: [pedido] } };
    const h = await preparar(respuestas);
    respuestas["/api/pedidos"] = new Error("Sin conexión");
    await h.ids.actualizar.eventos.click();
    assert.equal(h.ids.pedidos.children.length, 0);
    assert.equal(h.ids.activos.textContent, "—");
    assert.equal(h.ids.mensaje.textContent, "No se pudieron cargar los pedidos.");
});
