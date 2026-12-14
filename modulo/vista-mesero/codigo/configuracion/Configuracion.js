export const config = Object.freeze({

    baseUrl:
    globalThis.window?.DEVORA_API_BASE_URL ||
    `http://${globalThis.window?.location.hostname || "localhost"}:3001/api`,

  intervaloActualizacion: 5000,

  storageKey: "devora:mesero:sesion",

  routes: Object.freeze({

    login: "/auth/login",

    usuario: "/auth/yo",

    mesas: "/meseros/me/mesas",

    platosListos: "/meseros/me/platos-listos",

    cuenta: (id) =>
      `/comensales/${encodeURIComponent(id)}/cuenta`,

    entrega: (id) =>
      `/meseros/detalles/${encodeURIComponent(id)}/entrega`,

    pagoDemo: (id) =>
      `/meseros/comensales/${encodeURIComponent(id)}/pago-demo`

  })

});