import { ESTADOS, agruparPlatos, minutosEspera, siguienteEstado } from "./cola.js";
import { mostrarFechaBolivia } from "../../js/fechas.js";

export function crearVistaCocina(documento) {
    const mensaje = documento.getElementById("mensaje");
    const actualizar = documento.getElementById("actualizar");
    let botones = [];

    function agregar(padre, etiqueta, texto, clase = "") {
        const elemento = documento.createElement(etiqueta);
        elemento.textContent = texto;
        elemento.className = clase;
        padre.appendChild(elemento);
        return elemento;
    }

    function mostrarCola(lineas, cambiar) {
        botones = [];
        for (const estado of ESTADOS) {
            const lista = documento.getElementById(estado);
            const contador = documento.getElementById(`cantidad-${estado}`);
            const grupos = agruparPlatos(lineas, estado);
            lista.replaceChildren();
            let cantidad = 0;
            for (const grupo of grupos) {
                cantidad += grupo.cantidad;
                const tarjeta = agregar(lista, "article", "", "tarjeta");
                agregar(tarjeta, "h3", `${grupo.cantidad} × ${grupo.nombre}`);
                for (const linea of grupo.lineas) {
                    const detalle = agregar(tarjeta, "div", "", "detalle");
                    agregar(detalle, "strong", `${linea.cantidad} unidad(es) · Mesa ${linea.mesaId}`);
                    agregar(detalle, "p", `Pedido #${linea.pedidoId} · Detalle #${linea.detalleId}`);
                    agregar(detalle, "p", `${mostrarFechaBolivia(linea.fecha)} · ${minutosEspera(linea.fecha)} min de espera`);
                    const destino = siguienteEstado(estado);
                    if (destino) {
                        const texto = destino === "listo" ? "Marcar listo" : "Iniciar preparación";
                        const boton = agregar(detalle, "button", texto);
                        boton.type = "button";
                        boton.addEventListener("click", () => cambiar(linea.detalleId, destino));
                        botones.push(boton);
                    } else {
                        agregar(detalle, "p", "Listo para recoger", "listo");
                    }
                }
            }
            contador.textContent = String(cantidad);
            if (grupos.length === 0) agregar(lista, "p", "No hay platos.", "vacio");
        }
    }

    function mostrarMensaje(texto) {
        mensaje.textContent = texto;
    }

    function bloquear(ocupado, datosVigentes) {
        actualizar.disabled = ocupado;
        for (const boton of botones) boton.disabled = ocupado || !datosVigentes;
    }

    function registrarEventos(cargar) {
        actualizar.addEventListener("click", cargar);
    }

    return { mostrarCola, mostrarMensaje, bloquear, registrarEventos };
}
