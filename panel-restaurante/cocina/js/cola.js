// Los estados de cocina son por detalle, no por pedido completo.
export const ESTADOS = ["pendiente", "en_preparacion", "listo"];

export function siguienteEstado(estado) {
    if (estado === "pendiente") return "en_preparacion";
    if (estado === "en_preparacion") return "listo";
    return null;
}

export function prepararCola(lineas) {
    if (!Array.isArray(lineas)) throw new Error("Formato de cola incorrecto.");
    const resultado = [];
    const ids = new Set();
    for (const linea of lineas) {
        if (!linea || !ESTADOS.includes(linea.estado) ||
            !["number", "string"].includes(typeof linea.detalleId) ||
            String(linea.detalleId).trim() === "" ||
            !Number.isInteger(linea.cantidad) || linea.cantidad < 1 ||
            !linea.productoId || !linea.nombre || !linea.pedidoId || !linea.mesaId ||
            !Number.isFinite(Date.parse(linea.fecha))) {
            throw new Error("Detalle de cocina inválido.");
        }
        const id = String(linea.detalleId);
        if (!ids.has(id)) {
            ids.add(id);
            resultado.push(linea);
        }
    }
    resultado.sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
    return resultado;
}

export function agruparPlatos(lineas, estado) {
    const grupos = [];
    for (const linea of lineas) {
        if (linea.estado !== estado) continue;
        let grupo = grupos.find(g => g.productoId === linea.productoId);
        if (!grupo) {
            grupo = { productoId: linea.productoId, nombre: linea.nombre, cantidad: 0, lineas: [] };
            grupos.push(grupo);
        }
        grupo.cantidad += linea.cantidad;
        grupo.lineas.push(linea);
    }
    return grupos;
}

export function minutosEspera(fecha, ahora = Date.now()) {
    return Math.max(0, Math.floor((ahora - Date.parse(fecha)) / 60000));
}
