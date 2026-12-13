import { crearApiCocina } from "./api.js";
import { crearVistaCocina } from "./view.js";
import { prepararCola, siguienteEstado } from "./cola.js";

export async function iniciarCocina({
    documento = globalThis.document,
    api = crearApiCocina(),
    intervaloMs = 0
} = {}) {
    const vista = crearVistaCocina(documento);
    let ocupado = false;
    let vigente = false;
    let lineas = [];

    async function consultar() {
        lineas = prepararCola(await api.obtenerCola());
        vista.mostrarCola(lineas, cambiar);
        vigente = true;
    }

    async function cargar() {
        if (ocupado) return;
        ocupado = true;
        vista.bloquear(true, vigente);
        try {
            await consultar();
            vista.mostrarMensaje("Cola actualizada.");
        } catch (error) {
            vigente = false;
            vista.mostrarMensaje(`No se pudo actualizar la cola. Datos no vigentes. ${error.message}`);
        } finally {
            ocupado = false;
            vista.bloquear(false, vigente);
        }
    }

    async function cambiar(id, estado) {
        if (ocupado || !vigente) return;
        const linea = lineas.find(item => item.detalleId === id);
        if (!linea || siguienteEstado(linea.estado) !== estado || estado === null) return;
        ocupado = true;
        vista.bloquear(true, vigente);
        try {
            await api.cambiarEstado(id, estado);
            await consultar();
            vista.mostrarMensaje("Cambio confirmado y cola actualizada.");
        } catch (error) {
            vigente = false;
            vista.mostrarMensaje(`No se pudo confirmar el estado actual. Actualiza antes de reintentar. ${error.message}`);
        } finally {
            ocupado = false;
            vista.bloquear(false, vigente);
        }
    }

    vista.registrarEventos(cargar);
    await cargar();
    let temporizador;
    if (intervaloMs > 0) temporizador = setInterval(cargar, intervaloMs);
    return function detener() {
        clearInterval(temporizador);
    };
}
