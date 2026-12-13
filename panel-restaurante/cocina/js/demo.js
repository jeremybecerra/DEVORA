import { siguienteEstado } from "./cola.js";

// Datos exclusivamente locales para desarrollar la interfaz.
// No envía peticiones, no guarda en MySQL y se reinicia al recargar.
export function crearApiDemo() {
    const ahora = Date.now();
    const fecha = minutos => new Date(ahora - minutos * 60000).toISOString();
    const lineas = [
        { detalleId: 1, pedidoId: 1, mesaId: "05", productoId: 1, nombre: "Silpancho", cantidad: 2, estado: "pendiente", fecha: fecha(8) },
        { detalleId: 2, pedidoId: 2, mesaId: "06", productoId: 1, nombre: "Silpancho", cantidad: 1, estado: "pendiente", fecha: fecha(4) },
        { detalleId: 3, pedidoId: 2, mesaId: "06", productoId: 5, nombre: "Limonada", cantidad: 2, estado: "en_preparacion", fecha: fecha(4) },
        { detalleId: 4, pedidoId: 3, mesaId: "03", productoId: 5, nombre: "Limonada", cantidad: 1, estado: "listo", fecha: fecha(10) }
    ];

    async function obtenerCola() {
        return lineas.map(linea => ({ ...linea }));
    }

    async function cambiarEstado(detalleId, estado) {
        const linea = lineas.find(item => item.detalleId === detalleId);
        if (!linea || siguienteEstado(linea.estado) !== estado || estado === null) {
            throw new Error("Transición no permitida.");
        }
        linea.estado = estado;
    }

    return { obtenerCola, cambiarEstado };
}
