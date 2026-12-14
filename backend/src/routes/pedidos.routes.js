import { Router } from 'express';
import { crearPedidoController } from '../controllers/pedido.controller.js';

/**
 * Listar todos los pedidos y cancelar son acciones del panel (admin).
 * Crear, ver y agregar productos exigen el token del comensal (con AUTH_REQUERIDA=true); además
 * el controlador comprueba que el pedido sea suyo. El admin puede verlos y ayudar.
 */
export function crearPedidosRouter(services, { soloAdmin, solo }) {
  const router = Router();
  const pedidos = crearPedidoController(services);
  router.get('/', soloAdmin, pedidos.listar);
  router.post('/', solo('comensal', 'admin'), pedidos.crear);
  router.get('/:id', solo('comensal', 'admin'), pedidos.obtener);
  router.post('/:id/items', solo('comensal', 'admin'), pedidos.agregarItems);
  router.patch('/:id/estado', soloAdmin, pedidos.cambiarEstado);
  return router;
}
