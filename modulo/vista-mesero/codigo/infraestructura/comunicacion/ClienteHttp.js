import { config } from "../../configuracion/Configuracion.js";

export class ErrorApi extends Error {

  constructor(message, status = 0, codigo = null) {
    super(message);

    this.name = "ErrorApi";
    this.status = status;
    this.codigo = codigo;
  }

}

export class ClienteHttp {

  constructor(
    baseUrl = config.baseUrl,
    fetcher = (...args) => globalThis.fetch(...args)
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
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

    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...options.headers
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    let response;

    try {

      response = await this.fetcher(
        `${this.baseUrl}${path}`,
        {
          ...options,
          headers
        }
      );

    } catch {

      throw new ErrorApi(
        "No se pudo conectar con el servidor."
      );

    }

    let data;

    try {
      data = await response.json();
    } catch {

      throw new ErrorApi(
        "El servidor devolvió una respuesta inválida.",
        response.status
      );

    }

    if (!response.ok) {

      throw new ErrorApi(
        data?.mensaje || "No se pudo completar la operación.",
        response.status,
        data?.codigo || null
      );

    }

    return data;
  }

}