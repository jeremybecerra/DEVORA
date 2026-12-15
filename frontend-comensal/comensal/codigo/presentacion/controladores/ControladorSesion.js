import {
    config
} from "../../configuracion/Configuracion.js";


export class ControladorSesion {

    // Recuperar sesión almacenada

    loadSession() {

        return this.almacenamiento.cargar();

    }


    // Guardar información de la sesión

    saveSession() {

        this.almacenamiento.guardar({

            name: this.session.name || "",

            guest: this.guest,

            cart: this.cart.snapshot(),

            order: this.order,

            payment: this.payment,

            operacionPedidoPendiente: this.operacionPedidoPendiente || null

        });

    }


    // Inicialización de la aplicación

    async init() {

        this.detenerSeguimiento();

        // Validar identificación de la mesa

        if (!this.tableId || this.tableId.length > 60) {

            this.view.home();

            return;

        }

        this.view.loading(
            "Comprobando la mesa…"
        );

        try {

            // Consultar mesa en el servidor

            this.table = await this.api.getMesa(
                this.tableId
            );

            if (!this.table) {

                this.view.state(

                    "Mesa no encontrada",

                    "El enlace de esta mesa no existe. Pide ayuda al personal."

                );

                return;

            }

            // Verificar disponibilidad de la mesa

            if (
                String(this.table.estado).toLowerCase() !==
                "abierta"
            ) {

                this.view.state(

                    "Mesa cerrada",

                    "Esta mesa no está disponible para recibir pedidos. Pide ayuda al personal."

                );

                return;

            }

            this.view.setTable(this.table);


            // Recuperar pagos del modo demostración

            if (
                config.demo &&
                this.payment?.estado === "pagado"
            ) {

                this.finishPayment();

                return;

            }


            // Recuperar pago pendiente de demostración

            if (
                config.demo &&
                this.payment?.id
            ) {

                this.view.pending(

                    this.table,

                    this.payment,

                    true

                );

                this.programarConfirmacionDemo();

                return;

            }


            // Recuperar cuenta individual del comensal

            if (!config.demo && this.guest?.id && this.operacionPedidoPendiente) {
                await this.loadMenu();
                this.showMenu("Hay un pedido sin confirmar. Reintenta con los mismos productos y cantidades.");
            } else if (
                this.order?.id &&
                this.guest?.id
            ) {

                if (!config.demo) {

                    await this.obtenerCuentaIndividual();

                }

                this.view.receipt(

                    this.table,

                    this.guest,

                    this.pedidoParaVista(),

                    config.demo

                );

            }


            // Recuperar menú de un comensal identificado

            else if (this.guest?.id) {

                await this.loadMenu();

            }


            // Solicitar nombre de un nuevo comensal

            else {

                this.view.name(

                    this.table,

                    this.session.name || ""

                );

            }


            // Iniciar actualización automática.
            // Solo realizará consultas cuando exista
            // un pedido y el comensal esté en su recibo.

            if (!config.demo) {

                this.iniciarSeguimiento();

            }

        } catch (error) {

            this.detenerSeguimiento();

            this.view.state(

                "Sin conexión",

                error.message,

                true

            );

        }

    }

}
