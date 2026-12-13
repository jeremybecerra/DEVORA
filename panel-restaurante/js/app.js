import { crearApi } from "./api.js";
import { crearVista } from "./view.js";
import { filtrarPorFecha } from "./fechas.js";

export async function iniciarPanel({
    documento = globalThis.document,
    fetcher,
    logger = console,
    intervaloMs = 0
} = {}) {
    const api = crearApi(fetcher);
    const vista = crearVista(documento);
    let ultimaSolicitud = 0;
    let cargando = false;

    async function cargarMesas() {
        try {
            vista.mostrarMesas(await api.obtenerMesas());
        } catch (error) {
            vista.mostrarErrorMesas();
            logger.error(error);
        }
    }

    async function cargarPedidos(automatico = false) {
        if (automatico && cargando) return;

        // Una respuesta antigua no debe reemplazar un filtro más reciente.
        const solicitud = ++ultimaSolicitud;
        cargando = true;
        if (!automatico) vista.mostrarCarga();

        const mesa = vista.obtenerMesaSeleccionada();
        const estado = vista.obtenerEstadoSeleccionado();
        const fecha = vista.obtenerFechaSeleccionada();

        try {
            const todos = await api.obtenerPedidos();
            let pedidos = todos;
            if (mesa !== "todas" || estado !== "todos") {
                pedidos = await api.obtenerPedidos(mesa, estado);
            }
            if (solicitud !== ultimaSolicitud) return;

            vista.mostrarResumen(todos);
            vista.mostrarPedidos(filtrarPorFecha(pedidos, fecha));
        } catch (error) {
            if (solicitud !== ultimaSolicitud) return;
            vista.mostrarErrorPedidos();
            logger.error(error);
        } finally {
            if (solicitud === ultimaSolicitud) cargando = false;
        }
    }

    vista.registrarEventos(() => cargarPedidos());
    await cargarMesas();
    await cargarPedidos();

    // En las pruebas normales no se inicia un temporizador.
    let temporizador;
    if (intervaloMs > 0) {
        temporizador = setInterval(() => cargarPedidos(true), intervaloMs);
    }
    return function detener() {
        clearInterval(temporizador);
    };
}
