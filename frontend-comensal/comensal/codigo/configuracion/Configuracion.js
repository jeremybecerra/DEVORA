// Contrato API de DEVORA — Segundo parcial.
export const config = Object.freeze({
  baseUrl: globalThis.window?.DEVORA_API_BASE_URL || "/api",
  demo: new URLSearchParams(
    globalThis.location?.search || ""
  ).get("demo") === "1",

  intervaloActualizacion: 5000,

  routes: Object.freeze({
    mesa: (id) => `/mesas/${encodeURIComponent(id)}`,
    llamarMesero: (id) => `/mesas/${encodeURIComponent(id)}/llamadas`,
    menu: "/productos",
    comensales: "/comensales",
    pedidos: "/pedidos",
    pedido: (id) => `/pedidos/${encodeURIComponent(id)}`,
    agregar: (id) => `/pedidos/${encodeURIComponent(id)}/items`,

    // Cuenta individual y modalidad de pago.
    cuenta: (id) => `/comensales/${encodeURIComponent(id)}/cuenta`,
    modalidadPago: (id) =>
      `/comensales/${encodeURIComponent(id)}/modalidad-pago`,

    // Rutas anteriores conservadas temporalmente.
    pagos: (id) => `/pedidos/${encodeURIComponent(id)}/pagos`,
    pago: (id) => `/pagos/${encodeURIComponent(id)}`,
  }),
});