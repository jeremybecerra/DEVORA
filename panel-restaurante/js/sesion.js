import { API_BASE } from "./config.js";

// El token permanece en memoria. Recargar o salir termina la sesión de esta vista.
export function crearSesion(roles, fetcher = (...args) => globalThis.fetch(...args), alExpirar = () => {}) {
    let token = "";
    async function iniciar(usuario, clave) {
        token = "";
        const respuesta = await fetcher(`${API_BASE}/auth/login`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usuario, clave })
        });
        if (!respuesta.ok) throw new Error(`No se pudo iniciar sesión (HTTP ${respuesta.status}).`);
        const datos = await respuesta.json();
        if (!roles.includes(datos.rol) || typeof datos.token !== "string" || !datos.token) {
            throw new Error("Esta cuenta no tiene acceso a esta vista.");
        }
        token = datos.token;
        return datos;
    }
    async function solicitar(url, opciones = {}) {
        if (!token) throw new Error("Inicia sesión primero.");
        const respuesta = await fetcher(url, { ...opciones, cache: "no-store",
            headers: { ...opciones.headers, Authorization: `Bearer ${token}` } });
        if (respuesta.status === 401) {
            token = "";
            alExpirar();
        }
        return respuesta;
    }
    return { iniciar, solicitar, cerrar() { token = ""; } };
}

export function prepararAcceso({ roles, iniciarVista, documento = document, fetcher, recargar = () => location.reload() }) {
    const formulario = documento.getElementById("login");
    const contenido = documento.getElementById("contenido");
    const salida = documento.getElementById("salir");
    const mensaje = documento.getElementById("mensajeLogin");
    const boton = documento.getElementById("entrar");
    const usuario = documento.getElementById("usuario");
    const clave = documento.getElementById("clave");
    const cuenta = documento.getElementById("cuenta");
    let detener;
    let finalizada = false;
    function terminar(texto) {
        finalizada = true;
        sesion.cerrar();
        detener?.();
        contenido.hidden = true;
        formulario.hidden = false;
        boton.disabled = true;
        cuenta.textContent = "";
        mensaje.textContent = texto;
        salida.hidden = false;
        salida.textContent = "Volver a iniciar sesión";
    }
    const sesion = crearSesion(roles, fetcher, () => terminar("Sesión vencida o no válida. Vuelve a iniciar sesión."));
    salida.addEventListener("click", () => { sesion.cerrar(); detener?.(); recargar(); });
    formulario.addEventListener("submit", async evento => {
        evento.preventDefault();
        if (boton.disabled || finalizada) return;
        boton.disabled = true;
        try {
            const datos = await sesion.iniciar(usuario.value.trim(), clave.value);
            clave.value = "";
            cuenta.textContent = `${datos.nombre || datos.rol} · ${datos.rol}`;
            formulario.hidden = true;
            contenido.hidden = false;
            salida.hidden = false;
            detener = await iniciarVista(sesion.solicitar);
            if (finalizada) detener?.();
        } catch (error) {
            clave.value = "";
            if (formulario.hidden) terminar("No se pudo iniciar la vista. Vuelve a iniciar sesión.");
            else mensaje.textContent = error.message;
        } finally {
            if (!finalizada) boton.disabled = false;
        }
    });
}
