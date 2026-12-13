import { config } from "../../configuracion/Configuracion.js";
import { CarritoCompras } from "../../dominio/modelos/CarritoCompras.js";
import { validarPedido } from "../../dominio/modelos/Validaciones.js";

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
    const items = this.cart.items(this.products).map(
      ({ productoId, cantidad }) => ({
        productoId,
        cantidad,
      })
    );

    if (!items.length) {
      this.showMenu("Agrega al menos un producto antes de confirmar.");
      return;
    }

    this.busy = true;
    this.showMenu();

    try {
      let response;

      if (this.order) {
        try {
          response = await this.api.addItems(
            this.order.id,
            items
          );
        } catch (error) {
          if (!config.demo && error.codigo === "PEDIDO_CERRADO") {
            response = await this.api.createOrder(
              this.tableId,
              this.guest.id,
              items
            );
          } else {
            throw error;
          }
        }
      } else {
        response = await this.api.createOrder(
          this.tableId,
          this.guest.id,
          items
        );
      }

      this.order = validarPedido(response);
      this.cart = new CarritoCompras();
      this.summaryOpen = false;
      this.saveSession();

    } catch (error) {
      this.busy = false;

      this.showMenu(
        error.message ||
        "No se pudo registrar el pedido."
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