import { config } from "../../configuracion/Configuracion.js";

import {
  IRepositorioMesero
} from "../../dominio/contratos/IRepositorioMesero.js";

import {
  ClienteHttp
} from "../comunicacion/ClienteHttp.js";

export class RepositorioMeseroHttp extends IRepositorioMesero {

  constructor(cliente = new ClienteHttp()) {
    super();
    this.cliente = cliente;
  }

  setToken(token) {
    this.cliente.setToken(token);
  }

  async login(usuario, clave) {

    this.setToken(null);

    const sesion = await this.cliente.request(
      config.routes.login,
      {
        method: "POST",
        body: JSON.stringify({
          usuario,
          clave
        })
      }
    );

    if (sesion?.rol !== "mesero" || !sesion?.token) {

      throw new Error(
        "Esta cuenta no tiene acceso a la vista del mesero."
      );

    }

    this.setToken(sesion.token);

    return sesion;
  }

  obtenerUsuario() {
    return this.cliente.request(
      config.routes.usuario
    );
  }

  obtenerMesas() {
    return this.cliente.request(
      config.routes.mesas
    );
  }

  obtenerPlatosListos() {
    return this.cliente.request(
      config.routes.platosListos
    );
  }

  obtenerCuenta(comensalId) {
    return this.cliente.request(
      config.routes.cuenta(comensalId)
    );
  }

  actualizarEntrega(detalleId, estado) {

    if (!["recogido", "entregado"].includes(estado)) {
      throw new Error("Estado de entrega inválido.");
    }

    return this.cliente.request(
      config.routes.entrega(detalleId),
      {
        method: "PATCH",
        body: JSON.stringify({ estado })
      }
    );
  }

  registrarPagoDemo(comensalId) {

    return this.cliente.request(
      config.routes.pagoDemo(comensalId),
      {
        method: "PATCH",
        body: JSON.stringify({
          estado: "registrado_demo"
        })
      }
    );

  }

}