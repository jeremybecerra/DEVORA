import { Router } from 'express';
import { autenticar, requerirRol } from '../middlewares/auth.js';
import { crearAuthRouter } from './auth.routes.js';
import { crearMeserosRouter } from './meseros.routes.js';
import { crearCocinaRouter } from './cocina.routes.js';
import { crearComensalesRouter } from './comensales.routes.js';
import { crearMesasRouter } from './mesas.routes.js';
import { crearPagosRouter } from './pagos.routes.js';
import { crearPedidosRouter } from './pedidos.routes.js';
import { crearProductosRouter } from './productos.routes.js';
import { crearSaludRouter } from './salud.routes.js';
import { crearAdminRouter, crearSesionesRouter } from './sesiones.routes.js';

/** Rutas públicas de la API (se muestran en GET /api). */
const RUTAS = [
  'GET /api/salud', 'POST /api/auth/login', 'GET /api/auth/yo',
  'GET /api/mesas', 'GET /api/mesas/:id', 'GET /api/mesas/:id/pedidos',
  'GET /api/productos',
  'POST /api/comensales', 'GET /api/comensales/:id',
  'GET /api/pedidos', 'POST /api/pedidos', 'GET /api/pedidos/:id',
  'POST /api/pedidos/:id/items', 'PATCH /api/pedidos/:id/estado',
  'GET /api/cocina/cola', 'PATCH /api/cocina/detalles/:id/estado',
  'GET /api/admin/mesas', 'GET /api/admin/meseros',
  'GET /api/comensales/:id/cuenta', 'PATCH /api/comensales/:id/modalidad-pago',
  'GET /api/meseros/me/mesas', 'GET /api/meseros/me/platos-listos',
  'PATCH /api/meseros/detalles/:id/entrega', 'PATCH /api/meseros/comensales/:id/pago-demo',
  'GET /api/sesiones/:id', 'PATCH /api/sesiones/:id/completar', 'PATCH /api/sesiones/:id/mesero',
  'GET /api/sesiones/:id/asignaciones', 'PATCH /api/sesiones/:id/cerrar',
];

/**
 * Une los módulos de la API. Cada recurso tiene su archivo de rutas y su controlador:
 * agregar un módulo nuevo es crear sus archivos y montarlo aquí con una línea.
 * Express 5 envía a errorHandler cualquier error de una función async.
 */
export function crearApiRouter(services, { fuenteDatos, verificarSalud, logger }) {
  const router = Router();
  router.get('/', (req, res) => res.json({ nombre: 'API DEVORA', version: '1.0.0', rutas: RUTAS }));
  router.use(crearSaludRouter({ fuenteDatos, verificarSalud, logger }));

  // Segundo parcial: cada solicitud puede traer un token; las rutas del personal exigen rol.
  const { authService } = services;
  const solo = (...roles) => requerirRol(authService, ...roles);
  router.use(autenticar(authService));
  router.use('/auth', crearAuthRouter(services));

  router.use('/mesas', crearMesasRouter(services, { soloAdmin: solo('admin') }));
  router.use('/productos', crearProductosRouter(services));
  router.use('/comensales', crearComensalesRouter(services, { solo }));
  router.use(crearPagosRouter(services));
  router.use('/pedidos', crearPedidosRouter(services, { soloAdmin: solo('admin'), solo }));
  router.use('/cocina', solo('cocina', 'admin'), crearCocinaRouter(services));
  router.use('/admin', solo('admin'), crearAdminRouter(services));
  router.use('/sesiones', solo('admin'), crearSesionesRouter(services));
  router.use('/meseros', solo('mesero'), crearMeserosRouter(services));
  return router;
}
