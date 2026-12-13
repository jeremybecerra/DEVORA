import { Router } from 'express';
import { crearComensalController } from '../controllers/comensal.controller.js';

export function crearComensalesRouter(services, { solo }) {
  const router = Router();
  const comensales = crearComensalController(services);
  router.post('/', comensales.registrar);
  router.get('/:id', comensales.obtener);
  router.get('/:id/cuenta', solo('comensal', 'mesero', 'admin'), comensales.cuenta);
  router.patch('/:id/modalidad-pago', solo('comensal', 'admin'), comensales.cambiarModalidad);
  return router;
}
