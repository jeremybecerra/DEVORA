import { VistaLogin } from "./VistaLogin.js";
import { VistaMesas } from "./VistaMesas.js";
import { VistaEntregas } from "./VistaEntregas.js";
import { VistaCuentas } from "./VistaCuentas.js";
import { escapeHtml } from "./UtilidadesVista.js";

export class VistaMesero {

    constructor(root) {

        this.root = root;

        this.loginView = new VistaLogin();
        this.mesasView = new VistaMesas();
        this.entregasView = new VistaEntregas();
        this.cuentasView = new VistaCuentas();

    }

    login(error = "", busy = false) {

        document.querySelector("#header-user").hidden = true;

        this.root.innerHTML =
            this.loginView.render(error, busy);
    }

    loading() {

        this.root.innerHTML = `
            <div class="loading">
                Cargando información...
            </div>
        `;
    }

    dashboard({
        usuario,
        mesas,
        platos,
        seccion,
        mesaSeleccionada,
        cuenta,
        cuentas = {},
        ocupado = false
    }) {

        document.querySelector("#header-user").hidden = false;

        document.querySelector("#user-name").textContent =
            usuario.nombre;

        const personas = mesas.reduce(
            (total, mesa) => total + Number(mesa.personas || 0),
            0
        );

        const listos = platos.filter(
            plato => plato.estado === "listo"
        ).length;

        let contenido = "";

        if (seccion === "entregas") {

            contenido = `
                <div class="section-title">
                    <h2>Platos pendientes de entrega</h2>
                </div>

                ${this.entregasView.render(platos, ocupado)}
            `;

                } else if (seccion === "detalle" && mesaSeleccionada) {

            contenido =
                this.cuentasView.renderMesa(
                    mesaSeleccionada,
                    ocupado,
                    cuentas
                );

        } else {

            contenido = `
                <div class="section-title">
                    <h2>Mis mesas asignadas</h2>
                </div>

                ${this.mesasView.render(mesas)}
            `;

        }

        this.root.innerHTML = `

            <section class="dashboard-heading">

                <p class="eyebrow">
                    Panel de servicio
                </p>

                <h1>
                    Hola, ${escapeHtml(usuario.nombre)}
                </h1>

                <p class="subtitle">
                    Organiza tus mesas, pedidos y entregas.
                </p>

            </section>

            <div class="summary-grid">

                <article class="summary-card">
                    <span>Mesas asignadas</span>
                    <strong>${mesas.length}</strong>
                </article>

                <article class="summary-card">
                    <span>Comensales</span>
                    <strong>${personas}</strong>
                </article>

                <article class="summary-card">
                    <span>Platos listos</span>
                    <strong>${listos}</strong>
                </article>

            </div>

            <nav class="navigation">

                <button
                    class="nav-button ${
                        seccion !== "entregas" ? "active" : ""
                    }"
                    data-action="mis-mesas">

                    Mis mesas

                </button>

                <button
                    class="nav-button ${
                        seccion === "entregas" ? "active" : ""
                    }"
                    data-action="platos-listos">

                    Platos listos (${listos})

                </button>

                <button
                    class="nav-button"
                    data-action="actualizar">

                    Actualizar

                </button>

            </nav>

            <section id="dashboard-content">
                ${contenido}
            </section>
        `;
    }
}