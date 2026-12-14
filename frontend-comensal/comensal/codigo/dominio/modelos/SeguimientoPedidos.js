export class SeguimientoPedidos {

    constructor() {

        this.estadoAnterior = null;

    }

    generarFirma(cuenta) {

        if (!cuenta) return null;

        return JSON.stringify({

            total: cuenta.total,

            modalidadPago: cuenta.modalidadPago,

            pagoDemoEstado: cuenta.pagoDemoEstado,

            pedidos: (cuenta.pedidos || []).map(pedido => ({

                id: pedido.id,

                estado: pedido.estado,

                total: pedido.total,

                detalles: (pedido.detalles || []).map(detalle => ({

                    id: detalle.detalleId,

                    productoId: detalle.productoId,

                    cantidad: detalle.cantidad,

                    estado: detalle.estado,

                    subtotal: detalle.subtotal

                }))

            }))

        });

    }

    detectarCambios(cuenta) {

        const estadoActual = this.generarFirma(cuenta);

        if (estadoActual === null) return false;

        const cambio =
            estadoActual !== this.estadoAnterior;

        this.estadoAnterior = estadoActual;

        return cambio;

    }

    reiniciar() {

        this.estadoAnterior = null;

    }

}