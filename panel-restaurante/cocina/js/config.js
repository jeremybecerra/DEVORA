import { API_BASE } from "../../js/config.js";

export const INTERVALO_MS = 5000;
// Contrato provisional: confirmar rutas y campos con Pamela.
export const RUTA_COLA = `${API_BASE}/cocina/cola`;
export function rutaEstado(detalleId) {
    return `${API_BASE}/cocina/detalles/${encodeURIComponent(detalleId)}/estado`;
}
