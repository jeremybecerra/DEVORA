// El restaurante utiliza la hora de Bolivia, aunque la API devuelva UTC.
const formato = new Intl.DateTimeFormat("es-BO", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
});

function partesFecha(fecha) {
    if (!fecha) return null;

    const instante = new Date(fecha);
    if (Number.isNaN(instante.getTime())) return null;

    const partes = {};
    for (const parte of formato.formatToParts(instante)) {
        partes[parte.type] = parte.value;
    }
    return partes;
}

export function fechaBolivia(fecha) {
    const partes = partesFecha(fecha);
    if (!partes) return "";
    return `${partes.year}-${partes.month}-${partes.day}`;
}

export function mostrarFechaBolivia(fecha) {
    const partes = partesFecha(fecha);
    if (!partes) return "Sin fecha";
    return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`;
}

export function filtrarPorFecha(pedidos, fecha) {
    if (!fecha) return pedidos;

    return pedidos.filter(function (pedido) {
        return fechaBolivia(pedido.fecha) === fecha;
    });
}
