import { IRepositorioComensal } from "../../dominio/contratos/IRepositorioComensal.js";
import { ClienteHttp } from "../comunicacion/ClienteHttp.js";

/**
 * Repositorio HTTP del comensal.
 * Toda la persistencia se delega al backend.
 */
export class RepositorioComensalHttp extends IRepositorioComensal {
  constructor(cliente = new ClienteHttp()) {
    super();
    this.cliente = cliente;
  }

  setToken(token) {
    this.cliente.setToken(token);
  }

  getMesa(id) {
    return this.cliente.getMesa(id);
  }

  getMenu() {
    return this.cliente.getMenu();
  }

  registerGuest(mesaId, nombre) {
    return this.cliente.registerGuest(mesaId, nombre);
  }

  createOrder(mesaId, comensalId, items, clave) {
    return this.cliente.createOrder(
      mesaId,
      comensalId,
      items,
      clave
    );
  }

  addItems(id, items, clave) {
    return this.cliente.addItems(id, items, clave);
  }

  getOrder(id) {
    return this.cliente.getOrder(id);
  }

  getCuenta(comensalId) {
    return this.cliente.getCuenta(comensalId);
  }

  actualizarModalidadPago(comensalId, modalidadPago) {
    return this.cliente.actualizarModalidadPago(
      comensalId,
      modalidadPago
    );
  }

  requestPayment(id, metodo, propina) {
    return this.cliente.requestPayment(id, metodo, propina);
  }

  getPayment(id) {
    return this.cliente.getPayment(id);
  }

  callWaiter(mesaId, comensalId) {
    return this.cliente.callWaiter(mesaId, comensalId);
  }
}
