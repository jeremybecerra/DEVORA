/** Cocina: cola de platos por preparar y cambio de estado por detalle. */
export function crearCocinaController({ cocinaService }) {
  return {
    async cola(req, res) {
      res.set('Cache-Control', 'no-store').json(await cocinaService.cola());
    },
    async cambiarEstado(req, res) {
      res.json(await cocinaService.cambiarEstado(req.params.id, req.body));
    },
  };
}
