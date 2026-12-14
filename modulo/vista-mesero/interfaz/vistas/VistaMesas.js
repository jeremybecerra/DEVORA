import {
    escapeHtml,
    dinero,
    modalidadPago
} from "./UtilidadesVista.js";

export class VistaMesas {

    render(mesas = []) {

        if (!mesas.length) {

            return `
                <div class="empty-state">
                    <h3>No tienes mesas asignadas</h3>
                    <p>Las mesas asignadas aparecerán aquí.</p>
                </div>
            `;
        }

        return `
            <div class="tables-grid">

                ${mesas.map(mesa => {

                    const personas = Number(mesa.personas) || 0;
                    const capacidad = Number(mesa.capacidad) || 0;
                    const platos = Number(mesa.platosListos) || 0;

                    const ocupacion = capacidad > 0
                        ? Math.min(100, Math.max(
                            0, personas / capacidad * 100
                        ))
                        : 0;

                    return `

                        <article class="service-table">

                            <div class="service-table-header">

                                <div>
                                    <span class="service-caption">
                                        Mesa asignada
                                    </span>

                                    <h3>
                                        ${escapeHtml(mesa.mesaNombre)}
                                    </h3>
                                </div>

                                <span class="service-status">
                                    En servicio
                                </span>

                            </div>

                            <div class="service-table-body">

                                <div class="service-metrics">

                                    <div class="service-metric">

                                        <span>Ocupación</span>

                                        <strong>
                                            ${personas}
                                            <small>/ ${capacidad}</small>
                                        </strong>

                                        <div class="occupancy-track">
                                            <div
                                                class="occupancy-fill"
                                                style="width: ${ocupacion}%">
                                            </div>
                                        </div>

                                    </div>

                                    <div class="service-metric">

                                        <span>Platos listos</span>

                                        <strong class="${
                                            platos > 0
                                                ? "ready-number"
                                                : ""
                                        }">
                                            ${platos}
                                        </strong>

                                        <small>Pendientes de recoger</small>

                                    </div>

                                </div>

                                <div class="service-list-heading">

                                    <span>Comensales</span>
                                    <span>Consumo</span>

                                </div>

                                <div class="service-people">

                                    ${(mesa.comensales || []).map(persona => {

                                        const inicial = String(
                                            persona.nombre || "C"
                                        ).trim().charAt(0).toUpperCase();

                                        const registrado =
                                            persona.pagoDemoEstado ===
                                            "registrado_demo";

                                        return `

                                            <div class="service-person">

                                                <div class="person-avatar">
                                                    ${escapeHtml(inicial)}
                                                </div>

                                                <div class="service-person-info">

                                                    <strong>
                                                        ${escapeHtml(persona.nombre)}
                                                    </strong>

                                                    <small>

                                                        ${registrado
                                                            ? "Pago simulado registrado"
                                                            : modalidadPago(
                                                                persona.modalidadPago
                                                            )}

                                                    </small>

                                                </div>

                                                <strong class="service-person-total">

                                                    ${dinero(persona.total)}

                                                </strong>

                                            </div>

                                        `;

                                    }).join("")}

                                </div>

                                <div class="service-total">

                                    <div>

                                        <small>Consumo acumulado</small>

                                        <strong>Total de la mesa</strong>

                                    </div>

                                    <strong class="service-total-amount">

                                        ${dinero(mesa.totalMesa)}

                                    </strong>

                                </div>

                                <button
                                    class="service-open-button"
                                    data-action="ver-mesa"
                                    data-id="${escapeHtml(mesa.sesionId)}">

                                    <span>Ver pedidos y cuentas</span>

                                    <svg width="20" height="20"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        aria-hidden="true">

                                        <path
                                            d="M5 12H19M12 5L19 12L12 19"
                                            stroke="currentColor"
                                            stroke-width="2"
                                            stroke-linecap="round"
                                            stroke-linejoin="round"/>

                                    </svg>

                                </button>

                            </div>

                        </article>

                    `;

                }).join("")}

            </div>
        `;
    }
}