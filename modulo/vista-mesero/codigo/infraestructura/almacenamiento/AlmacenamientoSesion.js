import { config } from "../../configuracion/Configuracion.js";

export class AlmacenamientoSesion {

  constructor(
    clave = config.storageKey,
    almacenamiento = globalThis.sessionStorage
  ) {
    this.clave = clave;
    this.almacenamiento = almacenamiento;
  }

  cargar() {

    try {

      return JSON.parse(
        this.almacenamiento?.getItem(this.clave) || "null"
      );

    } catch {
      return null;
    }

  }

  guardar(sesion) {

    const datos = {
      token: sesion.token,
      rol: sesion.rol,
      nombre: sesion.nombre,
      meseroId: sesion.meseroId,
      expiraEn: sesion.expiraEn
    };

    this.almacenamiento?.setItem(
      this.clave,
      JSON.stringify(datos)
    );
  }

  borrar() {
    this.almacenamiento?.removeItem(this.clave);
  }

}