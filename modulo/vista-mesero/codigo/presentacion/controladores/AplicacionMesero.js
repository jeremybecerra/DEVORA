import { config } from "../../configuracion/Configuracion.js";

import {
    RepositorioMeseroHttp
} from "../../infraestructura/repositorios/RepositorioMeseroHttp.js";

import {
    AlmacenamientoSesion
} from "../../infraestructura/almacenamiento/AlmacenamientoSesion.js";

import {
    VistaMesero
} from "../../../interfaz/vistas/VistaMesero.js";

export class AplicacionMesero {

    constructor() {

        this.api = new RepositorioMeseroHttp();

        this.almacenamiento = new AlmacenamientoSesion();

        this.view = new VistaMesero(
            document.querySelector("#app")
        );

        this.usuario = null;
        this.mesas = [];
        this.platos = [];
        this.seccion = "mesas";

        this.sesionSeleccionada = null;
        this.cuenta = null;
        this.cuentas = {};

        this.ocupado = false;
        this.actualizando = false;
        this.temporizador = null;

        this.generacion = 0;

        document.addEventListener(
            "submit",
            evento => this.onSubmit(evento)
        );

        document.addEventListener(
            "click",
            evento => this.onClick(evento)
        );

    }

    async init() {

        const sesion = this.almacenamiento.cargar();

        if (!sesion?.token) {

            this.view.login();

            return;

        }

        this.api.setToken(sesion.token);

        this.view.loading();

        try {

            const usuario = await this.api.obtenerUsuario();

            if (usuario.rol !== "mesero") {
                throw new Error("Acceso no autorizado.");
            }

            this.usuario = usuario;

            await this.actualizar(false);

            this.iniciarActualizacion();

        } catch (error) {

            this.logout(error.message);

        }

    }

    async onSubmit(evento) {

        if (evento.target.id !== "login-form") return;

        evento.preventDefault();

        if (this.ocupado) return;

        const datos = new FormData(evento.target);

        const usuario = String(datos.get("usuario")).trim();
        const clave = String(datos.get("clave"));

        this.ocupado = true;

        this.view.login("", true);

        try {

            const sesion = await this.api.login(usuario, clave);

            this.almacenamiento.guardar(sesion);

            this.usuario = sesion;

            this.ocupado = false;

            await this.actualizar(false);

            this.iniciarActualizacion();

        } catch (error) {

            this.logout(error.message);

        } finally {

            this.ocupado = false;

        }

    }

    async actualizar(silencioso = true) {

        if (!this.usuario || this.actualizando) return;

        this.actualizando = true;

        const generacion = this.generacion;

        try {

            const [mesas, platos] = await Promise.all([
                this.api.obtenerMesas(),
                this.api.obtenerPlatosListos()
            ]);

            if (generacion !== this.generacion) return;

            if (!Array.isArray(mesas) || !Array.isArray(platos)) {

                throw new Error(
                    "El servidor devolvió información inválida."
                );

            }

            this.mesas = mesas;
            this.platos = platos;

            const mesa = this.obtenerMesaSeleccionada();

            if (
                ["detalle", "cuenta"].includes(this.seccion)
                && !mesa
            ) {

                this.seccion = "mesas";
                this.sesionSeleccionada = null;
                this.cuenta = null;

            }

                if (this.seccion === "detalle") {

                await this.cargarCuentasMesa();

            }

            if (generacion !== this.generacion) return;

            this.render();

        } catch (error) {

            if (generacion !== this.generacion) return;

            if (error.status === 401) {

                this.logout("Tu sesión ha expirado.");

                return;

            }

            if (!silencioso) {
                throw error;
            }

            this.status(
                "No se pudo actualizar la información.",
                true
            );

        } finally {

            this.actualizando = false;

        }

    }
    async cargarCuentasMesa() {

    const mesa = this.obtenerMesaSeleccionada();

    if (!mesa) return;

    const generacion = this.generacion;
    const sesionId = this.sesionSeleccionada;

    const cuentas = {};

    await Promise.all(

        (mesa.comensales || []).map(async persona => {

            try {

                const cuenta = await this.api.obtenerCuenta(
                    persona.comensalId
                );

                console.log(
                    "Cuenta recibida:",
                    persona.nombre,
                    cuenta
                );

                cuentas[String(persona.comensalId)] = cuenta;

            } catch (error) {

                console.error(
                    "Error al consultar cuenta:",
                    persona.nombre,
                    persona.comensalId,
                    error
                );

                cuentas[String(persona.comensalId)] = {
                    error: error.message
                };

                if (
                    error.status === 401 &&
                    generacion === this.generacion
                ) {
                    this.logout("Tu sesión ha expirado.");
                }

            }

        })

    );

    if (
        generacion !== this.generacion ||
        sesionId !== this.sesionSeleccionada ||
        this.seccion !== "detalle"
    ) return;

    this.cuentas = cuentas;

    }
    obtenerMesaSeleccionada() {

        return this.mesas.find(
            mesa =>
                String(mesa.sesionId) ===
                String(this.sesionSeleccionada)
        );

    }


    render() {

    if (!this.usuario) return;

    this.view.dashboard({

        usuario: this.usuario,
        mesas: this.mesas,
        platos: this.platos,
        seccion: this.seccion,

        mesaSeleccionada:
            this.obtenerMesaSeleccionada(),

        cuenta: this.cuenta,
        cuentas: this.cuentas,

        ocupado: this.ocupado

    });



    }

    iniciarActualizacion() {

        clearInterval(this.temporizador);

        if (!this.usuario) return;

        this.temporizador = setInterval(() => {

            if (!this.ocupado) {

                this.actualizar(true);

            }

        }, config.intervaloActualizacion);

    }

    async onClick(evento) {

        const boton = evento.target.closest("[data-action]");

        if (!boton) return;

        const accion = boton.dataset.action;
        const id = boton.dataset.id;

        if (accion === "logout") {

            this.logout();

            return;

        }

        if (!this.usuario || this.ocupado) return;

        if (accion === "mis-mesas") {

            this.seccion = "mesas";
            this.cuenta = null;
            this.cuentas = {};
            this.render();

        }

        if (accion === "platos-listos") {

            this.seccion = "entregas";
            this.cuenta = null;
            this.render();

        }

                if (accion === "ver-mesa") {

            this.sesionSeleccionada = id;
            this.seccion = "detalle";
            this.cuentas = {};

            this.ocupado = true;
            this.render();

            const generacion = this.generacion;

            try {

                await this.cargarCuentasMesa();

            } catch (error) {

                this.manejarError(error, generacion);

            } finally {

                if (generacion === this.generacion) {

                    this.ocupado = false;
                    this.render();

                }

            }

        }

        if (accion === "volver-mesa") {

            this.seccion = "detalle";
            this.cuenta = null;
            this.render();

        }

        if (accion === "actualizar") {

            await this.actualizar(true);

        }

        if (accion === "ver-cuenta") {

            await this.verCuenta(id);

        }

        if (accion === "recoger") {

            await this.cambiarEntrega(id, "recogido");

        }

        if (accion === "entregar") {

            await this.cambiarEntrega(id, "entregado");

        }

        if (accion === "registrar-pago") {

            await this.registrarPago(id);

        }

    }

    async verCuenta(id) {

        this.ocupado = true;

        const generacion = this.generacion;

        try {

            const cuenta = await this.api.obtenerCuenta(id);

            if (generacion !== this.generacion) return;

            this.cuenta = cuenta;
            this.seccion = "cuenta";

        } catch (error) {

            this.manejarError(error, generacion);

        } finally {

            this.ocupado = false;
            this.render();

        }

    }

    async cambiarEntrega(id, estado) {

        this.ocupado = true;
        this.render();

        const generacion = this.generacion;

        try {

            await this.api.actualizarEntrega(id, estado);

            if (generacion !== this.generacion) return;

            this.status(
                estado === "recogido"
                    ? "Plato recogido."
                    : "Entrega confirmada."
            );

            await this.actualizar(true);

        } catch (error) {

            this.manejarError(error, generacion);

        } finally {

            this.ocupado = false;
            this.render();

        }

    }

    async registrarPago(id) {

        const confirmar = window.confirm(
            "¿Registrar este pago como una operación simulada?"
        );

        if (!confirmar) return;

        this.ocupado = true;
        this.render();

        const generacion = this.generacion;

        try {

            await this.api.registrarPagoDemo(id);

            if (generacion !== this.generacion) return;

            this.status("Pago registrado en simulación.");

            await this.actualizar(true);

        } catch (error) {

            this.manejarError(error, generacion);

        } finally {

            this.ocupado = false;
            this.render();

        }

    }

    manejarError(error, generacion) {

        if (generacion !== this.generacion) return;

        if (error.status === 401) {

            this.logout("Tu sesión ha expirado.");

            return;

        }

        this.status(
            error.message || "No se pudo completar la operación.",
            true
        );

    }

    logout(mensaje = "") {

        this.generacion++;

        clearInterval(this.temporizador);

        this.almacenamiento.borrar();

        this.api.setToken(null);

        this.usuario = null;
        this.mesas = [];
        this.platos = [];
        this.cuenta = null;
        this.sesionSeleccionada = null;
        this.seccion = "mesas";
        this.ocupado = false;

        this.view.login(mensaje);

    }

    status(mensaje, error = false) {

        const elemento = document.querySelector("#global-status");

        clearTimeout(this.statusTimer);

        elemento.textContent = mensaje;

        elemento.classList.toggle("is-error", error);

        elemento.hidden = false;

        this.statusTimer = setTimeout(() => {

            elemento.hidden = true;

        }, 5000);

    }
}