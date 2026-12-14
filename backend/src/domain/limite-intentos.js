/**
 * Cuenta intentos fallidos por clave (por ejemplo "usuario|ip") y bloquea la clave por un tiempo
 * cuando llega al máximo. Vive en memoria: basta para un solo servidor (el piloto) y se reinicia
 * al reiniciar el backend, lo que nunca deja a alguien bloqueado para siempre.
 */
export class LimiteIntentos {
  /**
   * @param {{ maximo: number, ventanaMs: number, ahora?: () => number }} opciones
   *   maximo: fallos permitidos dentro de la ventana; ventanaMs: duración de la ventana y del bloqueo.
   */
  constructor({ maximo, ventanaMs, ahora = Date.now }) {
    this.maximo = maximo;
    this.ventanaMs = ventanaMs;
    this.ahora = ahora;
    this.registros = new Map();
  }

  /** Segundos que faltan para desbloquear la clave, o 0 si no está bloqueada. */
  segundosBloqueado(clave) {
    const registro = this.#vigente(clave);
    if (!registro?.bloqueadoHasta) return 0;
    return Math.max(1, Math.ceil((registro.bloqueadoHasta - this.ahora()) / 1000));
  }

  /** Suma un fallo; al llegar al máximo bloquea la clave durante la ventana. */
  registrarFallo(clave) {
    const ahora = this.ahora();
    this.#limpiar(ahora);
    const registro = this.#vigente(clave) ?? { fallos: 0, inicio: ahora, bloqueadoHasta: 0 };
    registro.fallos += 1;
    if (registro.fallos >= this.maximo) registro.bloqueadoHasta = ahora + this.ventanaMs;
    this.registros.set(clave, registro);
  }

  /** Un acierto borra los fallos de esa clave. */
  reiniciar(clave) {
    this.registros.delete(clave);
  }

  /** Registro activo: dentro de su ventana o todavía bloqueado. */
  #vigente(clave) {
    const registro = this.registros.get(clave);
    if (!registro) return null;
    const ahora = this.ahora();
    if (registro.bloqueadoHasta > ahora) return registro;
    if (!registro.bloqueadoHasta && ahora - registro.inicio < this.ventanaMs) return registro;
    this.registros.delete(clave);
    return null;
  }

  /** Evita que el mapa crezca sin fin si alguien prueba miles de usuarios distintos. */
  #limpiar(ahora) {
    if (this.registros.size < 5000) return;
    for (const [clave, r] of this.registros) {
      if (r.bloqueadoHasta <= ahora && ahora - r.inicio >= this.ventanaMs) this.registros.delete(clave);
    }
  }
}
