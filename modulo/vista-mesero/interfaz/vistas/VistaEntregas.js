import {
    escapeHtml,
    estadoPlato
} from "./UtilidadesVista.js";

export class VistaEntregas {

    render(platos = [], ocupado = false) {

        if (!platos.length) {

            return `
                <div class="empty-state">

                    <h3>No hay platos pendientes de entrega</h3>

                    <p>
                        Los platos aparecerán cuando cocina
                        termine su preparación.
                    </p>

                </div>
            `;
        }

        return `
            <div class="cards-grid">

                ${platos.map(plato => `

                    <article class="card">

                        <div class="card-heading">

                            <h3>
                                ${escapeHtml(plato.nombre)}
                            </h3>

                            <span class="badge ${
                                plato.estado === "listo"
                                    ? "badge-success"
                                    : "badge-warning"
                            }">

                                ${escapeHtml(
                                    estadoPlato(plato.estado)
                                )}

                            </span>

                        </div>

                        <div class="info-row">
                            <span>Mesa</span>
                            <strong>
                                ${escapeHtml(plato.mesaId)}
                            </strong>
                        </div>

                        <div class="info-row">
                            <span>Comensal</span>
                            <strong>
                                ${escapeHtml(plato.comensalNombre)}
                            </strong>
                        </div>

                        <div class="info-row">
                            <span>Cantidad</span>
                            <strong>
                                ${escapeHtml(plato.cantidad)}
                            </strong>
                        </div>

                        <div class="card-actions">

                            ${plato.estado === "listo" ? `

                                <button
                                    class="btn btn-secondary"
                                    data-action="recoger"
                                    data-id="${escapeHtml(plato.detalleId)}"
                                    ${ocupado ? "disabled" : ""}>

                                    Recoger

                                </button>

                            ` : ""}

                            <button
                                class="btn btn-primary"
                                data-action="entregar"
                                data-id="${escapeHtml(plato.detalleId)}"
                                ${ocupado ? "disabled" : ""}>

                                Confirmar entrega

                            </button>

                        </div>

                    </article>

                `).join("")}

            </div>
        `;
    }
}