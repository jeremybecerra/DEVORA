import { RUTA_COLA, rutaEstado } from "./config.js";

export function crearApiCocina(fetcher = (...args) => globalThis.fetch(...args)) {
    async function solicitar(url, opciones) {
        const respuesta = await fetcher(url, opciones);
        if (!respuesta.ok) throw new Error(`Error HTTP ${respuesta.status}`);
        return respuesta;
    }

    async function obtenerCola() {
        const respuesta = await solicitar(RUTA_COLA, { cache: "no-store" });
        return respuesta.json();
    }

    async function cambiarEstado(detalleId, estado) {
        await solicitar(rutaEstado(detalleId), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ estado })
        });
    }

    return { obtenerCola, cambiarEstado };
}
