/** Contrato de acceso a datos del módulo comensal. */

export class IRepositorioComensal {

  setToken() {
    // El repositorio simulado no requiere autenticación.
  }

  getMesa() {
    throw new Error("Debe implementarse getMesa");
  }

  getMenu() {
    throw new Error("Debe implementarse getMenu");
  }

  registerGuest() {
    throw new Error("Debe implementarse registerGuest");
  }

  createOrder(mesaId, comensalId, items, clave) {
    throw new Error("Debe implementarse createOrder");
  }

  addItems(id, items, clave) {
    throw new Error("Debe implementarse addItems");
  }

  getOrder() {
    throw new Error("Debe implementarse getOrder");
  }

  callWaiter() {
    throw new Error("Debe implementarse callWaiter");
  }

  getCuenta() {
    throw new Error("Debe implementarse getCuenta");
  }

  actualizarModalidadPago() {
    throw new Error(
      "Debe implementarse actualizarModalidadPago"
    );
  }

  // Operaciones anteriores conservadas para la demo.

  requestPayment() {
    throw new Error("Debe implementarse requestPayment");
  }

  getPayment() {
    throw new Error("Debe implementarse getPayment");
  }
}
