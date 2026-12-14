export function escapeHtml(valor) {

    const caracteres = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    };

    return String(valor ?? "").replace(
        /[&<>"']/g,
        caracter => caracteres[caracter]
    );
}

export function dinero(valor) {

    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return "No disponible";
    }

    return new Intl.NumberFormat("es-BO", {
        style: "currency",
        currency: "BOB"
    }).format(numero);
}

export function modalidadPago(valor) {

    const modalidades = {
        efectivo: "Efectivo",
        qr_simulado: "QR",
        sin_definir: "Sin definir"
    };

    return modalidades[valor] || "Sin definir";
}

export function estadoPlato(valor) {

    const estados = {
        pendiente: "Pendiente",
        en_preparacion: "En preparación",
        listo: "Listo para recoger",
        recogido: "Recogido",
        entregado: "Entregado",
        cancelado: "Cancelado"
    };

    return estados[valor] || "Sin estado";
}