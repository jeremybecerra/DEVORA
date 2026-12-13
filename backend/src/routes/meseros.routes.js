import { Router } from 'express';

/** Vista del mesero. Siempre identifica al mesero por su token, nunca por un id en la URL. */
export function crearMeserosRouter({ meseroService }) {
  const router = Router();
  router.get('/me/mesas', async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await meseroService.misMesas(req.usuario));
  });
  router.get('/me/platos-listos', async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await meseroService.platosListos(req.usuario));
  });
  router.patch('/detalles/:id/entrega', async (req, res) => {
    res.json(await meseroService.registrarEntrega(req.usuario, req.params.id, req.body));
  });
  router.patch('/comensales/:id/pago-demo', async (req, res) => {
    res.json(await meseroService.registrarPagoDemo(req.usuario, req.params.id, req.body));
  });
  return router;
}
