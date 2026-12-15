import { config } from "../../configuracion/Configuracion.js";

export class ErrorComunicacionApi extends Error {
  constructor(message, status = 0, codigo = null) {
    super(message);
    this.name = "ErrorComunicacionApi";
    this.status = status;
    this.codigo = codigo;
  }
}

export class ClienteHttp {
  constructor(
    baseUrl = config.baseUrl,
    routes = config.routes,
    fetcher = (...args) => globalThis.fetch(...args)
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.routes = routes;
    this.fetcher = fetcher;
    this.token = null;
  }

  setToken(token) {
    this.token =
      typeof token === "string" && token.trim()
        ? token.trim()
        : null;
  }

  async request(path, options = {}) {
    let response;

    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...options.headers,
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    try {
      response = await this.fetcher(`${this.baseUrl}${path}`, {
        ...options,
        headers,
      });
    } catch {
      throw new ErrorComunicacionApi(
        "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo."
      );
    }

    let data;

    try {
      data = await response.json();
    } catch {
      throw new ErrorComunicacionApi(
        "El servidor devolvió una respuesta que no se puede leer.",
        response.status
      );
    }

    if (!response.ok) {
      const message =
        typeof data?.mensaje === "string"
          ? data.mensaje
          : this.errorMessage(response.status);

      throw new ErrorComunicacionApi(
        message,
        response.status,
        data?.codigo || null
      );
    }

    return data;
  }

  errorMessage(status) {
    if (status === 401)
      return "Tu sesión no es válida o ha expirado.";

    if (status === 403)
      return "No tienes permiso para realizar esta operación.";

    if (status === 404)
      return "No se encontró el recurso solicitado.";

    if (status === 409)
      return "La operación no está disponible en el estado actual.";

    if (status >= 400 && status < 500)
      return "Revisa los datos e inténtalo de nuevo.";

    return "El servidor no pudo completar la solicitud. Inténtalo de nuevo.";
  }

  async getMesa(id) {
    try {
      return await this.request(this.routes.mesa(id));
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  async getMenu() {
    const data = await this.request(this.routes.menu);

    if (!Array.isArray(data)) {
      throw new ErrorComunicacionApi(
        "El formato del menú no es válido."
      );
    }

    return data;
  }

  callWaiter(mesaId, comensalId = null) {
    return this.request(this.routes.llamarMesero(mesaId), {
      method: "POST",
      body: JSON.stringify({ comensalId }),
    });
  }

  async registerGuest(mesaId, nombre) {
    const guest = await this.request(this.routes.comensales, {
      method: "POST",
      body: JSON.stringify({ mesaId, nombre }),
    });

    this.setToken(guest?.token);

    return guest;
  }

  createOrder(mesaId, comensalId, items, clave) {
    return this.request(this.routes.pedidos, {
      method: "POST",
      headers: clave ? { "Idempotency-Key": clave } : {},
      body: JSON.stringify({ mesaId, comensalId, items }),
    });
  }

  addItems(orderId, items, clave) {
    return this.request(this.routes.agregar(orderId), {
      method: "POST",
      headers: clave ? { "Idempotency-Key": clave } : {},
      body: JSON.stringify({ items }),
    });
  }

  getOrder(id) {
    return this.request(this.routes.pedido(id));
  }

  getCuenta(comensalId) {
    return this.request(this.routes.cuenta(comensalId));
  }

  actualizarModalidadPago(comensalId, modalidadPago) {
    return this.request(
      this.routes.modalidadPago(comensalId),
      {
        method: "PATCH",
        body: JSON.stringify({ modalidadPago }),
      }
    );
  }

  requestPayment(orderId, metodo, propina) {
    return this.request(this.routes.pagos(orderId), {
      method: "POST",
      body: JSON.stringify({ metodo, propina }),
    });
  }

  getPayment(id) {
    return this.request(this.routes.pago(id));
  }
}
