// Una clave por operación lógica. No usar Math.random: el piloto también usa HTTP en LAN.
export function generarClavePedido(cryptoApi = globalThis.crypto) {
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("El navegador no permite generar una clave segura para el pedido.");
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function firmaItemsPedido(items) {
  return JSON.stringify(items.map(({ productoId, cantidad }) => [String(productoId), Number(cantidad)])
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]));
}

export function prepararOperacionPedido(pendiente, { mesaId, comensalId, orderId, items }, generarClave = generarClavePedido) {
  const firma = firmaItemsPedido(items);
  if (pendiente && String(pendiente.mesaId) === String(mesaId) && String(pendiente.comensalId) === String(comensalId)) {
    if (pendiente.firma !== firma) {
      throw new Error("Hay un pedido sin confirmar. Restablece los productos y cantidades originales y vuelve a confirmar, o consulta al personal.");
    }
    return pendiente;
  }
  return {
    mesaId, comensalId, orderId: orderId ?? null,
    tipo: orderId == null ? "crear" : "agregar",
    items: items.map(item => ({ ...item })), firma, clave: generarClave()
  };
}
