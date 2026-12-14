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

import {
    GestorAlertas
} from "../../dominio/modelos/GestorAlertas.js";

import {
    VistaAlertas
} from "../../../interfaz/vistas/VistaAlertas.js";
import {
    EstadoPanel
} from "../../dominio/modelos/EstadoPanel.js";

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
        this.statusTimer = null;

        this.generacion = 0;

        // Sistema de alertas de cocina

        this.gestorAlertas = new GestorAlertas();
        this.estadoPanel = new EstadoPanel();

        this.vistaAlertas = new VistaAlertas(
            document.querySelector("#notification-container")
        );

        // Eventos de la aplicación

        document.addEventListener(
            "submit",
            evento => this.onSubmit(evento)
        );

        document.addEventListener(
            "click",
            evento => this.onClick(evento)
        );

    }


    // ==========================================
    // INICIALIZACIÓN Y RECUPERACIÓN DE SESIÓN
    // ==========================================

    async init() {

        const sesion = this.almacenamiento.cargar();

        if (!sesion?.token) {

            this.view.login();

            return;

        }

        const generacion = this.generacion;

        this.api.setToken(sesion.token);

        this.view.loading();

        try {

            const usuario = await this.api.obtenerUsuario();

            if (generacion !== this.generacion) return;

            if (usuario.rol !== "mesero") {

                throw new Error(
                    "Acceso no autorizado."
                );

            }

            this.usuario = usuario;

            await this.actualizar(false);

            if (generacion !== this.generacion) return;

            this.iniciarActualizacion();

        } catch (error) {

            if (generacion !== this.generacion) return;

            this.logout(error.message);

        }

    }


    // ==========================================
    // INICIO DE SESIÓN
    // ==========================================

    async onSubmit(evento) {

        if (evento.target.id !== "login-form") return;

        evento.preventDefault();

        if (this.ocupado) return;

        const datos = new FormData(evento.target);

        const usuario = String(
            datos.get("usuario") || ""
        ).trim();

        const clave = String(
            datos.get("clave") || ""
        );

        if (!usuario || !clave) {

            this.view.login(
                "Completa el usuario y la contraseña."
            );

            return;

        }

        this.ocupado = true;

        const generacion = this.generacion;

        this.view.login("", true);

        try {

            const sesion = await this.api.login(
                usuario,
                clave
            );

            if (generacion !== this.generacion) return;

            this.almacenamiento.guardar(sesion);

            this.usuario = sesion;

            this.ocupado = false;

            await this.actualizar(false);

            if (generacion !== this.generacion) return;

            this.iniciarActualizacion();

        } catch (error) {

            if (generacion !== this.generacion) return;

            this.logout(error.message);

        } finally {

            if (generacion === this.generacion) {

                this.ocupado = false;

            }

        }

    }


    // ==========================================
    // ACTUALIZACIÓN DE MESAS Y PLATOS
    // ==========================================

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

            if (
                !Array.isArray(mesas) ||
                !Array.isArray(platos)
            ) {

                throw new Error(
                    "El servidor devolvió información inválida."
                );

            }

            // Detectar nuevos platos preparados por cocina

            const nuevosPlatos =
                this.gestorAlertas.detectar(platos);

            this.mesas = mesas;
            this.platos = platos;

            // Mostrar notificaciones de cocina

            if (nuevosPlatos.length > 0) {

                this.vistaAlertas.mostrar(
                    nuevosPlatos
                );

            }

            // Verificar que la mesa siga asignada al mesero

            const mesa = this.obtenerMesaSeleccionada();

            if (
                ["detalle", "cuenta"].includes(this.seccion)
                && !mesa
            ) {

                this.seccion = "mesas";

                this.sesionSeleccionada = null;

                this.cuenta = null;
                this.cuentas = {};

            }

            // Actualizar las cuentas individuales

            if (this.seccion === "detalle") {

                await this.cargarCuentasMesa();

            }

            if (generacion !== this.generacion) return;

            this.render();

        } catch (error) {

            if (generacion !== this.generacion) return;

            if (error.status === 401) {

                this.logout(
                    "Tu sesión ha expirado."
                );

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

            if (generacion === this.generacion) {

                this.actualizando = false;

            }

        }

    }


    // ==========================================
    // CONSULTA DE CUENTAS INDIVIDUALES
    // ==========================================

    async cargarCuentasMesa() {

        const mesa = this.obtenerMesaSeleccionada();

        if (!mesa) return;

        const generacion = this.generacion;

        const sesionId = this.sesionSeleccionada;

        const cuentas = {};

        await Promise.all(

            (mesa.comensales || []).map(async persona => {

                try {

                    const cuenta =
                        await this.api.obtenerCuenta(
                            persona.comensalId
                        );

                    cuentas[
                        String(persona.comensalId)
                    ] = cuenta;

                } catch (error) {

                    cuentas[
                        String(persona.comensalId)
                    ] = {

                        error:
                            error.message ||
                            "No se pudo consultar la cuenta."

                    };

                    if (
                        error.status === 401 &&
                        generacion === this.generacion
                    ) {

                        this.logout(
                            "Tu sesión ha expirado."
                        );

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


    // ==========================================
    // OBTENER MESA SELECCIONADA
    // ==========================================

    obtenerMesaSeleccionada() {

        return this.mesas.find(

            mesa =>

                String(mesa.sesionId) ===

                String(this.sesionSeleccionada)

        );

    }


    // ==========================================
    // RENDERIZADO DEL PANEL PRINCIPAL
    // ==========================================

    render() {

    if (!this.usuario) return;

    const estado = {

        usuario: this.usuario,

        mesas: this.mesas,

        platos: this.platos,

        seccion: this.seccion,

        sesionSeleccionada:
            this.sesionSeleccionada,

        cuentas: this.cuentas,

        ocupado: this.ocupado

    };

    // Evitar reconstrucciones innecesarias.

    if (!this.estadoPanel.detectarCambios(estado)) {

        return;

    }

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


    // ==========================================
    // ACTUALIZACIÓN AUTOMÁTICA
    // ==========================================

    iniciarActualizacion() {

        clearInterval(this.temporizador);

        if (!this.usuario) return;

        this.temporizador = setInterval(() => {

            if (!this.ocupado) {

                this.actualizar(true);

            }

        }, config.intervaloActualizacion);

    }


    // ==========================================
    // EVENTOS DE NAVEGACIÓN Y ACCIONES
    // ==========================================

    async onClick(evento) {

        const boton = evento.target.closest(
            "[data-action]"
        );

        if (!boton || boton.disabled) return;

        const accion = boton.dataset.action;

        const id = boton.dataset.id;


        // Cerrar sesión

        if (accion === "logout") {

            this.logout();

            return;

        }

        if (!this.usuario || this.ocupado) return;


        // Mostrar mesas asignadas

        if (accion === "mis-mesas") {

            this.seccion = "mesas";

            this.sesionSeleccionada = null;

            this.cuenta = null;
            this.cuentas = {};

            this.render();

            return;

        }


        // Mostrar platos listos

        if (accion === "platos-listos") {

            this.seccion = "entregas";

            this.sesionSeleccionada = null;

            this.cuenta = null;
            this.cuentas = {};

            this.render();

            return;

        }


        // Mostrar pedidos y cuentas de una mesa

        if (accion === "ver-mesa") {

            const mesa = this.mesas.find(

                elemento =>

                    String(elemento.sesionId) ===

                    String(id)

            );

            if (!mesa) {

                this.status(
                    "Esta mesa ya no está asignada.",
                    true
                );

                return;

            }

            this.sesionSeleccionada = id;

            this.seccion = "detalle";

            this.cuentas = {};

            this.ocupado = true;

            this.render();

            const generacion = this.generacion;

            try {

                await this.cargarCuentasMesa();

            } catch (error) {

                this.manejarError(
                    error,
                    generacion
                );

            } finally {

                if (generacion === this.generacion) {

                    this.ocupado = false;

                    this.render();

                }

            }

            return;

        }


        // Volver al detalle de la mesa

        if (accion === "volver-mesa") {

            this.seccion = this.obtenerMesaSeleccionada()
                ? "detalle"
                : "mesas";

            this.cuenta = null;

            this.render();

            return;

        }


        // Actualización manual

        if (accion === "actualizar") {

            await this.actualizar(true);

            return;

        }


        // Consultar cuenta individual

        if (accion === "ver-cuenta") {

            await this.verCuenta(id);

            return;

        }


        // Recoger un plato

        if (accion === "recoger") {

            await this.cambiarEntrega(
                id,
                "recogido"
            );

            return;

        }


        // Confirmar entrega de un plato

        if (accion === "entregar") {

            await this.cambiarEntrega(
                id,
                "entregado"
            );

            return;

        }


        // Registrar pago individual simulado

        if (accion === "registrar-pago") {

            await this.registrarPago(id);

        }

    }


    // ==========================================
    // CONSULTAR UNA CUENTA INDIVIDUAL
    // ==========================================

    async verCuenta(id) {

        const mesa = this.obtenerMesaSeleccionada();

        const pertenece = mesa?.comensales?.some(

            persona =>

                String(persona.comensalId) === String(id)

        );

        if (!pertenece) {

            this.status(
                "Esta cuenta no pertenece a tus mesas.",
                true
            );

            return;

        }

        this.ocupado = true;

        const generacion = this.generacion;

        try {

            const cuenta =
                await this.api.obtenerCuenta(id);

            if (generacion !== this.generacion) return;

            this.cuenta = cuenta;

            this.cuentas[String(id)] = cuenta;

            this.seccion = "detalle";

        } catch (error) {

            this.manejarError(
                error,
                generacion
            );

        } finally {

            if (generacion === this.generacion) {

                this.ocupado = false;

                this.render();

            }

        }

    }


    // ==========================================
    // RECOGIDA Y ENTREGA DE PLATOS
    // ==========================================

    async cambiarEntrega(id, estado) {

        const plato = this.platos.find(

            elemento =>

                String(elemento.detalleId) === String(id)

        );

        if (!plato) {

            this.status(
                "Este plato ya no está disponible.",
                true
            );

            return;

        }

        if (!["recogido", "entregado"].includes(estado)) {

            this.status(
                "Estado de entrega inválido.",
                true
            );

            return;

        }

        this.ocupado = true;

        this.render();

        const generacion = this.generacion;

        try {

            await this.api.actualizarEntrega(
                id,
                estado
            );

            if (generacion !== this.generacion) return;

            this.status(

                estado === "recogido"

                    ? "Plato recogido correctamente."

                    : "Entrega confirmada correctamente."

            );

            await this.actualizar(true);

        } catch (error) {

            this.manejarError(
                error,
                generacion
            );

        } finally {

            if (generacion === this.generacion) {

                this.ocupado = false;

                this.render();

            }

        }

    }


    // ==========================================
    // REGISTRO DE PAGO SIMULADO
    // ==========================================

    async registrarPago(id) {

        const mesa = this.obtenerMesaSeleccionada();

        const persona = mesa?.comensales?.find(

            comensal =>

                String(comensal.comensalId) === String(id)

        );

        if (!persona) {

            this.status(
                "Esta cuenta no pertenece a tus mesas.",
                true
            );

            return;

        }

        if (
            persona.pagoDemoEstado === "registrado_demo"
        ) {

            this.status(
                "El pago simulado ya está registrado."
            );

            return;

        }

        const confirmar = window.confirm(

            `¿Registrar el pago simulado de ${persona.nombre}? ` +

            "No se realizará ningún cobro real."

        );

        if (!confirmar) return;

        this.ocupado = true;

        this.render();

        const generacion = this.generacion;

        try {

            await this.api.registrarPagoDemo(id);

            if (generacion !== this.generacion) return;

            this.status(
                "Pago registrado en simulación."
            );

            await this.actualizar(true);

        } catch (error) {

            this.manejarError(
                error,
                generacion
            );

        } finally {

            if (generacion === this.generacion) {

                this.ocupado = false;

                this.render();

            }

        }

    }


    // ==========================================
    // MANEJO CENTRALIZADO DE ERRORES
    // ==========================================

    manejarError(error, generacion) {

        if (generacion !== this.generacion) return;

        if (error.status === 401) {

            this.logout(
                "Tu sesión ha expirado."
            );

            return;

        }

        if (error.status === 403) {

            this.status(
                "No tienes permiso para realizar esta operación.",
                true
            );

            return;

        }

        this.status(

            error.message ||

            "No se pudo completar la operación.",

            true

        );

    }


    // ==========================================
    // CIERRE DE SESIÓN
    // ==========================================

    logout(mensaje = "") {

        this.generacion++;

        clearInterval(this.temporizador);

        clearTimeout(this.statusTimer);

        this.temporizador = null;
        this.statusTimer = null;


        // Limpiar las notificaciones de cocina

        this.gestorAlertas.reiniciar();

        this.vistaAlertas.limpiar();
        this.estadoPanel.reiniciar();


        // Eliminar información de sesión

        this.almacenamiento.borrar();

        this.api.setToken(null);

        this.usuario = null;

        this.mesas = [];
        this.platos = [];

        this.cuenta = null;
        this.cuentas = {};

        this.sesionSeleccionada = null;

        this.seccion = "mesas";

        this.ocupado = false;
        this.actualizando = false;


        // Limpiar mensajes anteriores

        const elemento =
            document.querySelector("#global-status");

        if (elemento) {

            elemento.textContent = "";

            elemento.hidden = true;

            elemento.classList.remove("is-error");

        }


        // Regresar a la pantalla de inicio de sesión

        this.view.login(mensaje);

    }


    // ==========================================
    // MENSAJES DE ESTADO
    // ==========================================

    status(mensaje, error = false) {

        const elemento =
            document.querySelector("#global-status");

        if (!elemento) return;

        clearTimeout(this.statusTimer);

        elemento.textContent = mensaje;

        elemento.classList.toggle(
            "is-error",
            error
        );

        elemento.hidden = false;

        this.statusTimer = setTimeout(() => {

            elemento.hidden = true;

        }, 5000);

    }

}