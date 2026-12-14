import {
    config
} from "../../configuracion/Configuracion.js";

import {
    SeguimientoPedidos
} from "../../dominio/modelos/SeguimientoPedidos.js";


export class ControladorSeguimiento {

    // Iniciar seguimiento automático

    iniciarSeguimiento() {

        this.detenerSeguimiento();

        if (config.demo) return;

        this.seguimientoPedidos =
            new SeguimientoPedidos();

        this.consultandoSeguimiento = false;

        // Registrar el estado inicial disponible

        if (this.cuentaIndividual) {

            this.seguimientoPedidos.detectarCambios(
                this.cuentaIndividual
            );

        }

        this.temporizadorSeguimiento = setInterval(

            () => this.actualizarSeguimiento(),

            config.intervaloActualizacion || 5000

        );

    }


    // Detener seguimiento automático

    detenerSeguimiento() {

        clearInterval(
            this.temporizadorSeguimiento
        );

        this.temporizadorSeguimiento = null;

        this.seguimientoPedidos?.reiniciar();

    }


    // Comprobar si el comensal está viendo su recibo

    estaEnRecibo() {

        return Boolean(

            this.view.root.querySelector(
                '[data-action="refresh-order"]'
            )

        );

    }


    // Consultar automáticamente el estado del pedido

    async actualizarSeguimiento() {

        if (

            config.demo ||

            !this.guest?.id ||

            !this.order?.id ||

            this.busy ||

            this.consultandoSeguimiento ||

            !this.seguimientoPedidos ||

            !this.estaEnRecibo()

        ) return;


        const comensalId = this.guest.id;

        const seguimiento = this.seguimientoPedidos;

        // Evitar consultas simultáneas

        this.consultandoSeguimiento = true;
        this.busy = true;

        try {

            await this.obtenerCuentaIndividual();

            // Comprobar que la sesión no haya cambiado

            if (

                this.guest?.id !== comensalId ||

                this.seguimientoPedidos !== seguimiento ||

                !this.estaEnRecibo() ||

                !this.cuentaIndividual

            ) return;


            // Detectar cambios en la cuenta

            const cambio = seguimiento.detectarCambios(

                this.cuentaIndividual

            );

            if (!cambio) return;


            // Actualizar únicamente el recibo

            this.view.receipt(

                this.table,

                this.guest,

                this.pedidoParaVista(),

                false

            );

        } catch (error) {

            // Conservar la última información disponible
            // si existe un problema de comunicación.

            console.warn(

                "No se pudo actualizar el estado del pedido.",

                error.message

            );

        } finally {

            this.consultandoSeguimiento = false;
            this.busy = false;

        }

    }

}