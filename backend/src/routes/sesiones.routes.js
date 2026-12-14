import { Router } from 'express';
import { crearSesionController } from '../controllers/sesion.controller.js';

/** /api/admin: vistas de conjunto para el panel. */
export function crearAdminRouter(services) {
  const router = Router();
  const sesiones = crearSesionController(services);
  router.get('/mesas', sesiones.ocupacion);
  router.get('/meseros', sesiones.meseros);
  return router;
}

/** /api/sesiones: acciones del administrador sobre la visita de un grupo a una mesa. */
export function crearSesionesRouter(services) {
  const router = Router();
  const sesiones = crearSesionController(services);
  router.get('/:id', sesiones.obtener);
  router.patch('/:id/completar', sesiones.completar);
  router.patch('/:id/mesero', sesiones.reasignar);
  router.get('/:id/asignaciones', sesiones.historial);
  router.patch('/:id/cerrar', sesiones.cerrar);
  return router;
}
