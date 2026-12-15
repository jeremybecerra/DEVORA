import { config } from "../../configuracion/Configuracion.js";
import { CarritoCompras } from "../../dominio/modelos/CarritoCompras.js";
import { validarPedido } from "../../dominio/modelos/Validaciones.js";
import { prepararOperacionPedido, generarClavePedido } from "../../dominio/modelos/IdempotenciaPedidos.js";

export class ControladorPedidos {

  async obtenerCuentaIndividual() {
    if (!this.guest?.id || config.demo) return null;

    const cuenta = await this.api.getCuenta(this.guest.id);

    if (
      !cuenta ||
      !Array.isArray(cuenta.pedidos) ||
      cuenta.total == null ||
      !Number.isFinite(Number(cuenta.total)) ||
      Number(cuenta.total) < 0
    ) {
      throw new Error("El servidor devolvió una cuenta inválida.");
    }

    const pedidos = cuenta.pedidos.map(validarPedido);

    this.cuentaIndividual = {
      ...cuenta,
      pedidos,
      total: Number(cuenta.total),
    };

    this.guest.modalidadPago =
      cuenta.modalidadPago || "sin_definir";

    this.guest.pagoDemoEstado =
      cuenta.pagoDemoEstado || "pendiente";

    if (this.order?.id) {
      const actualizado = pedidos.find(
        pedido => String(pedido.id) === String(this.order.id)
      );

      if (actualizado) this.order = actualizado;
    }

    this.saveSession();

    return this.cuentaIndividual;
  }

  pedidoParaVista() {
    if (config.demo || !this.cuentaIndividual) {
      return this.order;
    }

    return {
      ...this.order,
      total: this.cuentaIndividual.total,
      detalles: this.cuentaIndividual.pedidos.flatMap(
        pedido => pedido.detalles
      ),
      pedidos: this.cuentaIndividual.pedidos,
      modalidadPago: this.cuentaIndividual.modalidadPago,
      pagoDemoEstado: this.cuentaIndividual.pagoDemoEstado,
    };
  }

 async confirm() {
    if (this.busy) return;

    const items = this.cart.items(this.products).map(
      ({ productoId, cantidad }) => ({ productoId, cantidad })
    );

    if (!items.length) {
      this.showMenu("Agrega al menos un producto antes de confirmar.");
      return;
    }

    this.busy = true;
    this.showMenu();

    try {
      let response;

      if (config.demo) {
        // El adaptador simulado mantiene su comportamiento anterior.
        response = this.order
          ? await this.api.addItems(this.order.id, items)
          : await this.api.createOrder(this.tableId, this.guest.id, items);
      } else {
        let operacion = prepararOperacionPedido(this.operacionPedidoPendiente, {
          mesaId: this.tableId,
          comensalId: this.guest.id,
          orderId: this.order?.id,
          items
        });

        this.operacionPedidoPendiente = operacion;

        // Guardar ANTES del envío para conservar la clave.
        this.saveSession();

        if (operacion.tipo === "agregar") {
          try {
            response = await this.api.addItems(
              operacion.orderId,
              operacion.items,
              operacion.clave
            );
          } catch (error) {
            if (error.codigo !== "PEDIDO_CERRADO") throw error;

            // El servidor rechazó el agregado.
            // Crear es una operación distinta.
            operacion = {
              ...operacion,
              tipo: "crear",
              orderId: null,
              clave: generarClavePedido()
            };

            this.operacionPedidoPendiente = operacion;
            this.saveSession();

            response = await this.api.createOrder(
              operacion.mesaId,
              operacion.comensalId,
              operacion.items,
              operacion.clave
            );
          }
        } else {
          response = await this.api.createOrder(
            operacion.mesaId,
            operacion.comensalId,
            operacion.items,
            operacion.clave
          );
        }
      }

      // Solo una respuesta válida permite borrar la clave y el carrito.
      this.order = validarPedido(response);
      this.cart = new CarritoCompras();
      this.summaryOpen = false;
      this.operacionPedidoPendiente = null;
      this.saveSession();

    } catch (error) {

      // Liberar la operación cuando el servidor rechaza el pedido.
      // Permite corregir el carrito y realizar una nueva confirmación.
      if ([400, 404, 409, 422].includes(error.status)) {
        this.operacionPedidoPendiente = null;
        this.saveSession();
      }

      this.busy = false;

      this.showMenu(
        error.message || "No se pudo registrar el pedido."
      );

      return;

    } finally {
      this.busy = false;
    }

    try {
      await this.obtenerCuentaIndividual();
    } catch {
      this.cuentaIndividual = null;

      this.status(
        "Pedido registrado. No se pudo actualizar el consumo acumulado.",
        true
      );
    }

    this.view.receipt(
      this.table,
      this.guest,
      this.pedidoParaVista(),
      config.demo
    );
  }

  async callWaiter(button) {
    if (!this.tableId || !this.table) return;

    button.disabled = true;
    this.status("Avisando al mesero…");

    try {
      await this.api.callWaiter(
        this.tableId,
        this.guest?.id || null
      );

      this.status(
        config.demo
          ? "Demostración: llamada simulada."
          : "Aviso enviado al mesero."
      );

    } catch (error) {
      this.status(
        error.message || "No se pudo llamar al mesero.",
        true
      );
    } finally {
      button.disabled = false;
    }
  }

  async refreshOrder() {
    if (!this.order?.id || this.busy) return;

    this.busy = true;

    try {
      if (config.demo) {
        this.order = validarPedido(
          await this.api.getOrder(this.order.id)
        );
      } else {
        await this.obtenerCuentaIndividual();
      }

      this.saveSession();

      this.view.receipt(
        this.table,
        this.guest,
        this.pedidoParaVista(),
        config.demo
      );

    } catch (error) {
      this.status(
        error.message || "No se pudo actualizar el pedido.",
        true
      );
    } finally {
      this.busy = false;
    }
  }
}
