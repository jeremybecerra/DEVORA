import {
    escapeHtml,
    dinero,
    modalidadPago,
    estadoPlato
} from "./UtilidadesVista.js";

export class VistaCuentas {

    renderMesa(mesa, ocupado = false, cuentas = {}) {

        return `
            <div class="section-title">

                <div>

                    <h2>
                        ${escapeHtml(mesa.mesaNombre)}
                    </h2>

                    <p class="subtitle">
                        ${escapeHtml(mesa.personas)} comensales
                        · Capacidad ${escapeHtml(mesa.capacidad)}
                    </p>

                </div>

                <button
                    class="btn btn-secondary"
                    data-action="mis-mesas">

                    Volver

                </button>

            </div>

            <div class="accounts-container">

                ${(mesa.comensales || []).map(persona => {

                    const cuenta = cuentas[String(persona.comensalId)];

                    const registrado =
                        persona.pagoDemoEstado === "registrado_demo";

                    return `

                        <article class="card account-card">

                            <div class="account-header">

                                <div>

                                    <p class="eyebrow">
                                        Cuenta individual
                                    </p>

                                    <h3>
                                        ${escapeHtml(persona.nombre)}
                                    </h3>

                                </div>

                                <strong class="account-amount">

                                    ${dinero(persona.total)}

                                </strong>

                            </div>

                            <div class="account-products">

                                ${ocupado && !cuenta ? `

                                    <p class="subtitle">
                                        Cargando pedidos...
                                    </p>

                                ` : cuenta?.error ? `

                                    <p class="error">
                                        ${escapeHtml(cuenta.error)}
                                    </p>

                                ` : !cuenta ? `

                                    <p class="subtitle">
                                        No se pudieron consultar los pedidos.
                                        Utiliza Actualizar para reintentar.
                                    </p>

                                ` : !cuenta.pedidos?.length ? `

                                    <p class="subtitle">
                                        Todavía no tiene pedidos.
                                    </p>

                                ` : cuenta.pedidos.map(pedido => `

                                    <div class="order-group">

                                        ${cuenta.pedidos.length > 1 ? `

                                            <p class="order-number">
                                                Pedido #${escapeHtml(pedido.id)}
                                            </p>

                                        ` : ""}

                                        ${(pedido.detalles || []).map(plato => `

                                           <div class="product-row">

                                                <div class="product-description">

                                                    <strong>
                                                        ${escapeHtml(plato.nombre)}
                                                    </strong>

                                                    <small class="product-state state-${escapeHtml(plato.estado)}">

                                                        ${escapeHtml(estadoPlato(plato.estado))}

                                                    </small>

                                                </div>

                                                <div class="product-price">

                                                    <span class="product-quantity">
                                                        ×${escapeHtml(plato.cantidad)}
                                                    </span>

                                                    <strong>
                                                        ${dinero(plato.subtotal)}
                                                    </strong>

                                                </div>

                                            </div>

                                        `).join("")}

                                    </div>

                                `).join("")}

                            </div>

                            <div class="account-payment">

                                <div>

                                    <small>Modalidad de pago</small>

                                    <strong>

                                        ${modalidadPago(persona.modalidadPago)}

                                    </strong>

                                </div>

                                ${registrado ? `

                                    <span class="badge badge-success">
                                        Registrado en simulación
                                    </span>

                                ` : `

                                    <button
                                        class="btn btn-primary"
                                        data-action="registrar-pago"
                                        data-id="${escapeHtml(persona.comensalId)}"
                                        ${ocupado ? "disabled" : ""}>

                                        Registrar pago simulado

                                    </button>

                                `}

                            </div>

                        </article>

                    `;

                }).join("")}

            </div>

            <div class="table-grand-total">

                <div>

                    <small>Consumo acumulado</small>

                    <h3>Total de la mesa</h3>

                </div>

                <strong>

                    ${dinero(mesa.totalMesa)}

                </strong>

            </div>
        `;
    }
}