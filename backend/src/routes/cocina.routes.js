import { Router } from 'express';
import { crearCocinaController } from '../controllers/cocina.controller.js';

export function crearCocinaRouter(services) {
  const router = Router();
  const cocina = crearCocinaController(services);
  router.get('/cola', cocina.cola);
  router.patch('/detalles/:id/estado', cocina.cambiarEstado);
  return router;
}
