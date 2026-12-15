import {
    AlmacenamientoSesion
} from "../../infraestructura/almacenamiento/AlmacenamientoSesion.js";

import {
    config
} from "../../configuracion/Configuracion.js";

import {
    crearApi
} from "../../infraestructura/fabricas/FabricaApi.js";

import {
    CarritoCompras
} from "../../dominio/modelos/CarritoCompras.js";

import {
    VistaComensal
} from "../../../interfaz/vistas/VistaComensal.js";

import {
    obtenerMesaDesdeUrl
} from "../../dominio/modelos/Validaciones.js";

import { ControladorSesion } from "./ControladorSesion.js";
import { ControladorMenu } from "./ControladorMenu.js";
import { ControladorEventos } from "./ControladorEventos.js";
import { ControladorPedidos } from "./ControladorPedidos.js";
import { ControladorPagos } from "./ControladorPagos.js";
import { ControladorSeguimiento } from "./ControladorSeguimiento.js";


class AplicacionComensal {

    constructor() {

        // Vista principal

        this.view = new VistaComensal(
            document.querySelector("#app"),
            document.querySelector("#header-table")
        );

        // Repositorio de comunicación

        this.api = crearApi();

        // Identificación de la mesa

        this.tableId = obtenerMesaDesdeUrl();

        this.storageKey =
            `devora:comensal:${config.demo ? "demo" : "api"}:${this.tableId}`;

        // Recuperación de sesión

        this.almacenamiento =
            new AlmacenamientoSesion(this.storageKey);

        this.session = this.loadSession();

        this.cart = new CarritoCompras(
            this.session.cart
        );

        this.products = [];
        this.category = null;

        this.guest = this.session.guest || null;

        // Recuperar autenticación al recargar

        this.api.setToken?.(
            this.guest?.token || null
        );

        // Información del pedido y pago

        this.order = this.session.order || null;
        this.operacionPedidoPendiente = this.session.operacionPedidoPendiente || null;
        this.payment = this.session.payment || null;

        this.cuentaIndividual = null;

        this.checkout = null;
        this.summaryOpen = false;
        this.detailId = null;
        this.busy = false;

        // Seguimiento automático de pedidos

        this.seguimientoPedidos = null;
        this.temporizadorSeguimiento = null;
        this.consultandoSeguimiento = false;

        // Eventos de interacción

        this.view.root.addEventListener(
            "click",
            event => this.onClick(event)
        );

        document.querySelector(
            "#call-waiter"
        ).addEventListener(
            "click",
            event => this.onClick(event)
        );

        this.view.root.addEventListener(
            "submit",
            event => this.onSubmit(event)
        );

        this.view.root.addEventListener(
            "input",
            event => this.onInput(event)
        );

        this.view.root.addEventListener(
            "keydown",
            event => this.onKeydown(event)
        );

    }

}


// Composición de controladores especializados.
// Cada controlador conserva el contexto compartido
// de la aplicación principal.

const controladores = [

    ControladorSesion,

    ControladorMenu,

    ControladorEventos,

    ControladorPedidos,

    ControladorPagos,

    ControladorSeguimiento

];

for (const Controlador of controladores) {

    const metodos = Object.getOwnPropertyDescriptors(
        Controlador.prototype
    );

    delete metodos.constructor;

    Object.defineProperties(
        AplicacionComensal.prototype,
        metodos
    );

}


export { AplicacionComensal };
