import { crearApiAdmin } from "./admin-api.js";
import { mostrarFechaBolivia } from "./fechas.js";

// Etiquetas de presentación; los valores de la API no se modifican.
export function etiquetaEstado(estado) {
    const etiquetas = {
        abierta: "Abierta", cerrada: "Cerrada", formando: "Formando grupo",
        completa: "Completa", en_servicio: "En servicio",
        automatica: "Automática", manual: "Manual", activa: "Activa", finalizada: "Finalizada"
    };
    return Object.hasOwn(etiquetas, estado) ? etiquetas[estado] : String(estado ?? "—");
}

export function resumirMesas(mesas) {
    return {
        libres: mesas.filter(m => !m.sesion && m.estadoMesa === "abierta").length,
        ocupadas: mesas.filter(m => m.sesion && m.sesion.estado !== "cerrada").length,
        completas: mesas.filter(m => ["completa", "en_servicio"].includes(m.sesion?.estado)).length,
        sinMesero: mesas.filter(m => m.sesion?.estado === "completa" && !m.mesero).length
    };
}

export function iniciarAdmin({ documento = document, api, fetcher, intervaloMs = 5000, confirmar = texto => globalThis.confirm(texto) } = {}) {
    api = api || crearApiAdmin(fetcher);
    const el = id => documento.getElementById(id);
    const mesa = el("adminMesa"), mesero = el("adminMesero"), motivo = el("adminMotivo");
    const completar = el("adminCompletar"), reasignar = el("adminReasignar"), cerrar = el("adminCerrar");
    const cancelar = el("adminCancelar"), pedido = el("adminPedido"), actualizar = el("adminActualizar");
    const mensaje = el("adminMensaje"), tabla = el("adminTabla"), historial = el("adminHistorial");
    let mesas = [], meseros = [], ocupado = false, vigente = false, detenido = false;
    function actual() { return mesas.find(m => String(m.mesaId) === mesa.value); }
    function controles() {
        const m = actual(), s = m?.sesion;
        mesa.disabled = ocupado || !vigente;
        mesero.disabled = ocupado || !vigente;
        motivo.disabled = ocupado || !vigente;
        completar.disabled = ocupado || !vigente || s?.estado !== "formando";
        reasignar.disabled = ocupado || !vigente || !["completa", "en_servicio"].includes(s?.estado) || !meseros.some(x => x.activo && String(x.id) === mesero.value && String(x.id) !== String(m?.mesero?.id)) || !motivo.value.trim();
        cerrar.disabled = ocupado || !vigente || !s || s.estado === "cerrada";
        cancelar.disabled = ocupado || !vigente || !Number.isSafeInteger(Number(pedido.value)) || Number(pedido.value) <= 0;
        actualizar.disabled = ocupado;
    }
    function opciones(select, datos, texto, valor) {
        const previo = select.value;
        select.replaceChildren();
        const vacia = documento.createElement("option");
        vacia.value = ""; vacia.textContent = "Seleccionar"; select.appendChild(vacia);
        for (const d of datos) {
            const opcion = documento.createElement("option");
            opcion.value = String(valor(d)); opcion.textContent = texto(d); select.appendChild(opcion);
        }
        select.value = datos.some(d => String(valor(d)) === previo) ? previo : "";
    }
    function fila(destino, valores) {
        const tr = documento.createElement("tr");
        for (const valor of valores) {
            const td = documento.createElement("td"); td.textContent = String(valor); tr.appendChild(td);
        }
        destino.appendChild(tr);
    }
    function mostrar() {
        const resumen = resumirMesas(mesas);
        for (const [id, cantidad] of Object.entries(resumen)) el(`admin-${id}`).textContent = String(cantidad);
        tabla.replaceChildren();
        for (const m of mesas) fila(tabla, [m.nombre, m.sesion ? etiquetaEstado(m.sesion.estado) : (m.estadoMesa === "abierta" ? "Libre" : etiquetaEstado(m.estadoMesa)), `${m.sesion?.personas || 0}/${m.capacidad}`, m.mesero?.nombre || (m.sesion?.estado === "completa" ? "ALERTA: sin mesero" : "—"), m.pedidosActivos]);
        opciones(mesa, mesas.filter(m => m.sesion && m.sesion.estado !== "cerrada"), m => `${m.nombre} · ${etiquetaEstado(m.sesion.estado)}`, m => m.mesaId);
        opciones(mesero, meseros.filter(m => m.activo), m => `${m.nombre} (${m.mesasActivas} mesas)`, m => m.id);
    }
    async function cargar() {
        const sesionAnterior = actual()?.sesion?.id;
        [mesas, meseros] = await Promise.all([api.obtenerMesas(), api.obtenerMeseros()]);
        if (sesionAnterior !== undefined && actual()?.sesion?.id !== sesionAnterior) {
            mesa.value = ""; mesero.value = ""; motivo.value = "";
        }
        mostrar();
        historial.replaceChildren();
        const s = actual()?.sesion;
        if (s) {
            const datos = await api.obtenerHistorial(s.id);
            for (const h of datos) fila(historial, [h.meseroNombre, etiquetaEstado(h.origen), h.motivo || "—", etiquetaEstado(h.estado), mostrarFechaBolivia(h.asignadaEn), h.finalizadaEn ? mostrarFechaBolivia(h.finalizadaEn) : "—"]);
        }
        vigente = true;
    }
    function invalidar() {
        vigente = false;
        tabla.replaceChildren(); historial.replaceChildren();
        for (const id of ["libres", "ocupadas", "completas", "sinMesero"]) el(`admin-${id}`).textContent = "—";
    }
    async function ejecutar(accion) {
        if (ocupado || detenido) return;
        ocupado = true; controles();
        let confirmado = false;
        try {
            if (accion) { await accion(); confirmado = true; }
            await cargar();
            mensaje.textContent = confirmado ? "Operación confirmada. Datos actualizados." : "Ocupación actualizada.";
        } catch (error) {
            invalidar();
            mensaje.textContent = `${confirmado ? "Operación confirmada, pero no se pudo refrescar." : "No se pudo confirmar la operación o consulta."} ${error.message} Actualiza antes de reintentar.`;
        } finally { ocupado = false; controles(); }
    }
    actualizar.addEventListener("click", () => ejecutar());
    mesa.addEventListener("change", () => { motivo.value = ""; mesero.value = ""; return ejecutar(); });
    mesero.addEventListener("change", controles);
    motivo.addEventListener("input", controles);
    pedido.addEventListener("input", controles);
    completar.addEventListener("click", () => { if (!completar.disabled) return ejecutar(() => api.completar(actual().sesion.id)); });
    reasignar.addEventListener("click", () => {
        if (!reasignar.disabled) return ejecutar(() => api.reasignar(actual().sesion.id, Number(mesero.value), motivo.value.trim()));
    });
    cerrar.addEventListener("click", () => {
        if (!cerrar.disabled && confirmar("¿Cerrar la sesión seleccionada?")) return ejecutar(() => api.cerrar(actual().sesion.id));
    });
    cancelar.addEventListener("click", () => {
        if (!cancelar.disabled && confirmar(`¿Cancelar pedido #${pedido.value}? Solo se permite si todos sus detalles siguen pendientes.`)) return ejecutar(() => api.cancelar(Number(pedido.value)));
    });
    controles();
    const listo = ejecutar();
    const temporizador = intervaloMs > 0 ? setInterval(() => ejecutar(), intervaloMs) : undefined;
    return { listo, detener() { detenido = true; clearInterval(temporizador); } };
}
