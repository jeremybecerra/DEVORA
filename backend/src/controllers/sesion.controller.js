/** Panel del administrador: ocupación de mesas, meseros y control de sesiones. */
export function crearSesionController({ sesionService }) {
  return {
    async ocupacion(req, res) {
      res.set('Cache-Control', 'no-store').json(await sesionService.ocupacion());
    },
    async meseros(req, res) {
      res.set('Cache-Control', 'no-store').json(await sesionService.listarMeseros());
    },
    async obtener(req, res) {
      res.json(await sesionService.obtener(req.params.id));
    },
    async completar(req, res) {
      res.json(await sesionService.completar(req.params.id));
    },
    async reasignar(req, res) {
      res.json(await sesionService.reasignar(req.params.id, req.body));
    },
    async historial(req, res) {
      res.json(await sesionService.historial(req.params.id));
    },
    async cerrar(req, res) {
      res.json(await sesionService.cerrar(req.params.id));
    },
  };
}
