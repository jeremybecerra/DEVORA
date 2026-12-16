import test from "node:test";
import assert from "node:assert/strict";

import { crearApi, FabricaRepositorios } from "../comensal/codigo/infraestructura/fabricas/FabricaApi.js";
import { FabricaEstrategiasPago } from "../comensal/codigo/infraestructura/fabricas/FabricaEstrategiasPago.js";
import { RepositorioComensalHttp } from "../comensal/codigo/infraestructura/repositorios/RepositorioComensalHttp.js";
import { RepositorioComensalSimulado } from "../comensal/codigo/infraestructura/repositorios/RepositorioComensalSimulado.js";
import { config } from "../comensal/codigo/configuracion/Configuracion.js";

test("La fabrica crea el repositorio HTTP predeterminado", () => {
  assert.equal(config.demo, false);
  assert.ok(crearApi() instanceof RepositorioComensalHttp);
});

test("La fabrica conserva la seleccion explicita de modo demo", () => {
  assert.ok(
    FabricaRepositorios.crearRepositorioComensal(true)
    instanceof RepositorioComensalSimulado
  );

  assert.ok(
    FabricaRepositorios.crearRepositorioComensal(false)
    instanceof RepositorioComensalHttp
  );
});

test("La fabrica devuelve todas las estrategias permitidas", () => {
  const estrategias = FabricaEstrategiasPago.disponibles();

  assert.equal(estrategias.length, 2);

  assert.deepEqual(
    estrategias.map(e => e.metodo),
    ["efectivo", "qr"]
  );
});

test("La fabrica genera instancias independientes", () => {
  assert.notEqual(
    FabricaEstrategiasPago.crear("qr"),
    FabricaEstrategiasPago.crear("qr")
  );
});

test("La configuracion codifica identificadores especiales", () => {
  assert.equal(
    config.routes.mesa("05/06"),
    "/mesas/05%2F06"
  );

  assert.equal(
    config.routes.llamarMesero("05"),
    "/mesas/05/llamadas"
  );
});
