import { config } from "../../configuracion/Configuracion.js";
import { CarritoCompras } from "../../dominio/modelos/CarritoCompras.js";
import { CalculadoraCuenta } from "../../dominio/modelos/CalculadoraCuenta.js";
import {
  validarPago,
  esperaConfirmacionPagoDemo
} from "../../dominio/modelos/Validaciones.js";

export class ControladorPagos {

  async startPayment() {
    if (!this.order?.id || this.busy) return;

    this.summaryOpen = false;
    this.detailId = null;

    if (!this.cart.empty()) {
      this.view.confirmPay(
        this.table,
        this.pedidoParaVista(),
        this.cart.items(this.products)
      );
      return;
    }

    await this.openPayment();
  }

  async openPayment() {
    if (!this.order?.id || this.busy) return;

    this.busy = true;

    try {
      if (!config.demo) {
        await this.obtenerCuentaIndividual();
      }

      const cuenta = this.pedidoParaVista();

      this.checkout = new CalculadoraCuenta(cuenta.total);

      if (!config.demo) {
        const modalidad = this.guest.modalidadPago;

        if (modalidad === "efectivo") {
          this.checkout.setMethod("efectivo");
        }

        if (modalidad === "qr_simulado") {
          this.checkout.setMethod("qr");
        }
      }

      this.view.payment(
        this.table,
        cuenta,
        this.checkout,
        "",
        false,
        config.demo
      );

    } catch (error) {
      this.status(
        error.message || "No se pudo consultar tu cuenta.",
        true
      );
    } finally {
      this.busy = false;
    }
  }

  async requestPayment() {
    if (
      !this.order?.id ||
      !this.guest?.id ||
      !this.checkout?.method ||
      this.checkout.error ||
      this.busy
    ) return;

    this.busy = true;

    this.view.payment(
      this.table,
      this.pedidoParaVista(),
      this.checkout,
      "",
      true,
      config.demo
    );

    try {
      if (config.demo) {

        this.payment = validarPago(
          await this.api.requestPayment(
            this.order.id,
            this.checkout.method,
            this.checkout.tip()
          )
        );

        this.saveSession();

        if (this.payment.estado === "pagado") {
          this.finishPayment();
        } else {
          this.view.pending(
            this.table,
            this.payment,
            true
          );

          this.programarConfirmacionDemo();
        }

        return;
      }

      const modalidadPago =
        this.checkout.method === "qr"
          ? "qr_simulado"
          : "efectivo";

      const response =
        await this.api.actualizarModalidadPago(
          this.guest.id,
          modalidadPago
        );

      if (response?.modalidadPago !== modalidadPago) {
        throw new Error(
          "El servidor no confirmó la modalidad seleccionada."
        );
      }

      this.guest.modalidadPago = modalidadPago;

      if (this.cuentaIndividual) {
        this.cuentaIndividual.modalidadPago = modalidadPago;
      }

      this.payment = null;
      this.saveSession();

      this.view.payment(
        this.table,
        this.pedidoParaVista(),
        this.checkout,
        "",
        false,
        false
      );

    } catch (error) {
      this.view.payment(
        this.table,
        this.pedidoParaVista(),
        this.checkout,
        error.message ||
          "No se pudo registrar la modalidad.",
        false,
        config.demo
      );
    } finally {
      this.busy = false;
    }
  }

  async checkPayment() {
    if (!config.demo) {
      await this.refreshOrder();
      return;
    }

    if (!this.payment?.id || this.busy) return;

    this.busy = true;

    try {
      this.payment = validarPago(
        await this.api.confirmDemoPayment(
          this.payment.id
        )
      );

      this.saveSession();

      if (this.payment.estado === "pagado") {
        this.finishPayment();
      } else {
        this.view.pending(
          this.table,
          this.payment,
          true
        );
      }

    } catch (error) {
      this.status(error.message, true);
    } finally {
      this.busy = false;
    }
  }

  programarConfirmacionDemo() {
    clearTimeout(this.temporizadorPago);

    if (
      !config.demo ||
      !["efectivo", "qr"].includes(this.payment?.metodo) ||
      !["pendiente_cobro", "pendiente_pago"].includes(
        this.payment.estado
      )
    ) return;

    const id = this.payment.id;

    this.temporizadorPago = setTimeout(async () => {
      if (this.payment?.id !== id) return;

      try {
        const confirmed = validarPago(
          await this.api.confirmDemoPayment(id)
        );

        if (this.payment?.id !== id) return;

        this.payment = confirmed;
        this.saveSession();
        this.finishPayment();

      } catch {
        this.view.pending(
          this.table,
          this.payment,
          true,
          "No se pudo terminar la simulación."
        );
      }
    }, esperaConfirmacionPagoDemo(this.payment));
  }

  finishPayment() {
    if (!config.demo || this.payment?.estado !== "pagado") {
      return;
    }

    clearTimeout(this.temporizadorPago);

    const method = this.payment.metodo;

    this.api.endSession(
      this.order?.id,
      this.payment.id
    );

    this.almacenamiento.borrar();

    this.session = {};
    this.cart = new CarritoCompras();
    this.guest = null;
    this.order = null;
    this.payment = null;
    this.checkout = null;
    this.cuentaIndividual = null;
    this.tableId = null;

    this.api.setToken?.(null);

    this.status("");

    history.replaceState({}, "", "/");

    this.view.thankYou(true, method);
  }
}