import { escapeHtml } from "./UtilidadesVista.js";

export class VistaAlertas {

    constructor(root) {

        this.root = root;
        this.temporizadores = new Set();

    }

    mostrar(platos = []) {

        for (const plato of platos) {

            const alerta = document.createElement("article");

            alerta.className = "notification-card";

            alerta.innerHTML = `

                <div class="notification-icon">

                    <svg
                        width="25"
                        height="25"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true">

                        <path
                            d="M20 6L9 17L4 12"
                            stroke="currentColor"
                            stroke-width="2.5"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                        />

                    </svg>

                </div>

                <div class="notification-content">

                    <span class="notification-caption">
                        Cocina
                    </span>

                    <h3>Nuevo plato listo</h3>

                    <strong>

                        ${escapeHtml(plato.nombre)}
                        ×${escapeHtml(plato.cantidad)}

                    </strong>

                    <p>

                        Mesa ${escapeHtml(plato.mesaId)}
                        · ${escapeHtml(plato.comensalNombre)}

                    </p>

                    <button
                        class="notification-button"
                        data-action="platos-listos">

                        Ver platos listos

                    </button>

                </div>

                <button
                    class="notification-close"
                    type="button"
                    aria-label="Cerrar notificación">

                    &times;

                </button>

            `;

            const cerrar = () => {

                clearTimeout(temporizador);

                this.temporizadores.delete(
                    temporizador
                );

                alerta.remove();

            };

            const temporizador = setTimeout(
                cerrar,
                12000
            );

            this.temporizadores.add(temporizador);

            alerta.querySelector(
                ".notification-close"
            ).addEventListener("click", cerrar);

            alerta.querySelector(
                ".notification-button"
            ).addEventListener("click", cerrar);

            this.root.appendChild(alerta);

        }

    }

    limpiar() {

        for (const temporizador of this.temporizadores) {

            clearTimeout(temporizador);

        }

        this.temporizadores.clear();

        this.root.replaceChildren();

    }

}