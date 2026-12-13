import { mostrarFechaBolivia } from "./fechas.js";

export function crearVista(documento) {
    const tabla = documento.getElementById("pedidos");
    const filtro = documento.getElementById("filtroMesa");
    const filtroEstado = documento.getElementById("filtroEstado");
    const filtroFecha = documento.getElementById("filtroFecha");
    const mensaje = documento.getElementById("mensaje");
    const estadoMesas = documento.getElementById("estadoMesas");
    const botonActualizar = documento.getElementById("actualizar");
    const activos = documento.getElementById("activos");
    const mesasActivas = documento.getElementById("mesasActivas");
    const preparando = documento.getElementById("preparando");
    const listos = documento.getElementById("listos");

    function agregarCelda(fila, contenido) {
        const celda = documento.createElement("td");
        celda.textContent = String(contenido);
        fila.appendChild(celda);
    }

    function mostrarMesas(mesas) {
        filtro.replaceChildren();
        const todas = documento.createElement("option");
        todas.value = "todas";
        todas.textContent = "Todas las mesas";
        filtro.appendChild(todas);

        for (const mesa of mesas) {
            const opcion = documento.createElement("option");
            opcion.value = mesa.id;
            opcion.textContent = mesa.nombre;
            filtro.appendChild(opcion);
        }
        estadoMesas.textContent = "";
    }

    function nombreEstado(estado) {
        switch (estado) {
            case "recibido": return "Recibido";
            case "en_preparacion": return "En preparación";
            case "listo": return "Listo";
            case "recogido": return "Recogido";
            case "entregado": return "Entregado";
            case "cancelado": return "Cancelado";
            default: return "Estado desconocido";
        }
    }

    function mostrarResumen(pedidos) {
        let cantidadActivos = 0;
        let cantidadPreparando = 0;
        let cantidadListos = 0;
        const mesas = new Set();

        for (const pedido of pedidos) {
            if (["recibido", "en_preparacion", "listo", "recogido"].includes(pedido.estado)) {
                cantidadActivos++;
                mesas.add(pedido.mesaId);
            }
            if (pedido.estado === "en_preparacion") cantidadPreparando++;
            if (pedido.estado === "listo") cantidadListos++;
        }
        activos.textContent = String(cantidadActivos);
        mesasActivas.textContent = String(mesas.size);
        preparando.textContent = String(cantidadPreparando);
        listos.textContent = String(cantidadListos);
    }

    function mostrarPedidos(pedidos) {
        tabla.replaceChildren();
        if (pedidos.length === 0) {
            mensaje.textContent = "No hay pedidos para mostrar.";
            return;
        }
        for (const pedido of pedidos) {
            const fila = documento.createElement("tr");
            let productos = "Sin detalles";
            if (Array.isArray(pedido.detalles)) {
                productos = pedido.detalles.map(function (detalle) {
                    return `${detalle.nombre} x${detalle.cantidad}`;
                }).join(", ");
            }
            agregarCelda(fila, pedido.mesaId);
            agregarCelda(fila, pedido.comensalNombre);
            agregarCelda(fila, productos);
            agregarCelda(fila, `Bs ${pedido.total}`);
            agregarCelda(fila, nombreEstado(pedido.estado));
            agregarCelda(fila, mostrarFechaBolivia(pedido.fecha));
            agregarCelda(fila, `#${pedido.id}`);
            tabla.appendChild(fila);
        }
        mensaje.textContent = `${pedidos.length} pedido(s) encontrado(s).`;
    }

    function mostrarCarga() {
        mensaje.textContent = "Cargando pedidos...";
        tabla.replaceChildren();
    }

    function mostrarErrorMesas() {
        estadoMesas.textContent = "No se pudieron cargar las mesas.";
    }

    function mostrarErrorPedidos() {
        tabla.replaceChildren();
        activos.textContent = "—";
        mesasActivas.textContent = "—";
        preparando.textContent = "—";
        listos.textContent = "—";
        mensaje.textContent = "No se pudieron cargar los pedidos.";
    }

    function obtenerMesaSeleccionada() { return filtro.value; }
    function obtenerEstadoSeleccionado() { return filtroEstado.value; }
    function obtenerFechaSeleccionada() { return filtroFecha.value; }

    function registrarEventos(actualizar) {
        filtro.addEventListener("change", actualizar);
        filtroEstado.addEventListener("change", actualizar);
        filtroFecha.addEventListener("change", actualizar);
        botonActualizar.addEventListener("click", actualizar);
    }

    return {
        mostrarMesas, mostrarResumen, mostrarPedidos, mostrarCarga,
        mostrarErrorMesas, mostrarErrorPedidos, obtenerMesaSeleccionada,
        obtenerEstadoSeleccionado, obtenerFechaSeleccionada, registrarEventos
    };
}
