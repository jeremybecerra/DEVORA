import { escapeHtml } from "./UtilidadesVista.js";

export class VistaLogin {

    render(error = "", busy = false) {

        return `
            <section class="login-container">

                <div class="login-card">

                    <p class="eyebrow">
                        Personal de servicio
                    </p>

                    <h1>Bienvenido</h1>

                    <p class="subtitle">
                        Inicia sesión para consultar tus mesas
                        y organizar el servicio.
                    </p>

                    ${error ? `
                        <p class="error" role="alert">
                            ${escapeHtml(error)}
                        </p>
                    ` : ""}

                    <form id="login-form">

                        <div class="field">

                            <label for="usuario">
                                Usuario
                            </label>

                            <input
                                id="usuario"
                                name="usuario"
                                type="text"
                                autocomplete="username"
                                placeholder="Ingresa tu usuario"
                                required
                                ${busy ? "disabled" : ""}
                            >

                        </div>

                        <div class="field">

                            <label for="clave">
                                Contraseña
                            </label>

                            <input
                                id="clave"
                                name="clave"
                                type="password"
                                autocomplete="current-password"
                                placeholder="Ingresa tu contraseña"
                                required
                                ${busy ? "disabled" : ""}
                            >

                        </div>

                        <button
                            class="btn btn-primary btn-full"
                            type="submit"
                            ${busy ? "disabled" : ""}>

                            ${busy
                                ? "Iniciando sesión..."
                                : "Iniciar sesión"}

                        </button>

                    </form>

                </div>

            </section>
        `;
    }
}