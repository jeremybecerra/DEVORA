import { API_BASE } from "./config.js";

export function crearApiAdmin(fetcher) {
    async function solicitar(ruta, metodo = "GET", datos) {
        const opciones = { method: metodo, cache: "no-store" };
        if (datos !== undefined) {
            opciones.headers = { "Content-Type": "application/json" };
            opciones.body = JSON.stringify(datos);
        }
        const respuesta = await fetcher(`${API_BASE}${ruta}`, opciones);
        if (!respuesta.ok) {
            const error = await respuesta.json().catch(() => ({}));
            throw new Error(`${error.codigo || `HTTP ${respuesta.status}`}: ${error.mensaje || "No se pudo completar la operación."}`);
        }
        return respuesta.status === 204 ? null : respuesta.json();
    }
    async function lista(ruta) {
        const datos = await solicitar(ruta);
        if (!Array.isArray(datos)) throw new Error("La API no devolvió una lista válida.");
        return datos;
    }
    const sesion = id => `/sesiones/${encodeURIComponent(id)}`;
    return {
        obtenerMesas: () => lista("/admin/mesas"),
        obtenerMeseros: () => lista("/admin/meseros"),
        obtenerHistorial: id => lista(`${sesion(id)}/asignaciones`),
        completar: id => solicitar(`${sesion(id)}/completar`, "PATCH"),
        reasignar: (id, meseroId, motivo) => solicitar(`${sesion(id)}/mesero`, "PATCH", { meseroId, motivo }),
        cerrar: id => solicitar(`${sesion(id)}/cerrar`, "PATCH"),
        cancelar: id => solicitar(`/pedidos/${encodeURIComponent(id)}/estado`, "PATCH", { estado: "cancelado" })
    };
}
