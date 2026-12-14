export class GestorAlertas {

    constructor() {
        this.conocidos = new Set();
        this.inicializado = false;
    }

    detectar(platos = []) {

        const listos = platos.filter(
            plato => plato.estado === "listo"
        );

        const actuales = new Set(
            listos.map(
                plato => String(plato.detalleId)
            )
        );

        if (!this.inicializado) {

            this.conocidos = actuales;
            this.inicializado = true;

            return [];

        }

        const nuevos = listos.filter(
            plato => !this.conocidos.has(
                String(plato.detalleId)
            )
        );

        this.conocidos = actuales;

        return nuevos;

    }

    reiniciar() {

        this.conocidos.clear();
        this.inicializado = false;

    }

}