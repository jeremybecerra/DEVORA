import test from "node:test";
import assert from "node:assert/strict";

import {
    AlmacenamientoSesion
} from "../codigo/infraestructura/almacenamiento/AlmacenamientoSesion.js";


function crearAlmacenamiento() {

    const datos = new Map();

    const storage = {

        getItem: clave =>
            datos.get(clave) ?? null,

        setItem: (clave, valor) =>
            datos.set(clave, valor),

        removeItem: clave =>
            datos.delete(clave)

    };

    return {

        storage,

        sesion: new AlmacenamientoSesion(
            "devora:mesero:prueba",
            storage
        )

    };

}


const datosSesion = {

    token: "token-prueba",

    rol: "mesero",

    nombre: "Mesero Piloto A",

    meseroId: 1001,

    expiraEn: 3600

};


test("retorna null cuando no existe una sesión", () => {

    const { sesion } = crearAlmacenamiento();

    assert.equal(
        sesion.cargar(),
        null
    );

});


test("guarda y recupera correctamente la sesión", () => {

    const { sesion } = crearAlmacenamiento();

    sesion.guardar(datosSesion);

    assert.deepEqual(
        sesion.cargar(),
        datosSesion
    );

});


test("no almacena la contraseña del mesero", () => {

    const { sesion } = crearAlmacenamiento();

    sesion.guardar({

        ...datosSesion,

        clave: "contraseña-prueba"

    });

    assert.equal(
        sesion.cargar().clave,
        undefined
    );

});


test("elimina los datos al cerrar sesión", () => {

    const { sesion } = crearAlmacenamiento();

    sesion.guardar(datosSesion);

    sesion.borrar();

    assert.equal(
        sesion.cargar(),
        null
    );

});


test("maneja información de sesión corrupta", () => {

    const { sesion, storage } =
        crearAlmacenamiento();

    storage.setItem(

        "devora:mesero:prueba",

        "JSON incorrecto"

    );

    assert.equal(
        sesion.cargar(),
        null
    );

});


test("mantiene separadas las sesiones de distintos módulos", () => {

    const { sesion, storage } =
        crearAlmacenamiento();

    storage.setItem(
        "devora:comensal:api:05",
        "sesion-comensal"
    );

    sesion.guardar(datosSesion);

    sesion.borrar();

    assert.equal(

        storage.getItem("devora:comensal:api:05"),

        "sesion-comensal"

    );

});