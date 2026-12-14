export class EstadoPanel {

    constructor() {

        this.firmaAnterior = null;

    }

    generarFirma(estado) {

        return JSON.stringify({

            usuario: estado.usuario,

            mesas: estado.mesas || [],

            platos: estado.platos || [],

            cuentas: estado.cuentas || {},

            seccion: estado.seccion,

            sesionSeleccionada:
                estado.sesionSeleccionada,

            ocupado: Boolean(estado.ocupado)

        });

    }

    detectarCambios(estado) {

        const firmaActual =
            this.generarFirma(estado);

        const cambio =
            firmaActual !== this.firmaAnterior;

        this.firmaAnterior = firmaActual;

        return cambio;

    }

    reiniciar() {

        this.firmaAnterior = null;

    }

}