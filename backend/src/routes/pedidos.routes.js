import { Router } from 'express';
import { crearPedidoController } from '../controllers/pedido.controller.js';

/** Listar todos los pedidos y cancelar son acciones del panel (admin). */
export function crearPedidosRouter(services, { soloAdmin }) {
  const router = Router();
  const pedidos = crearPedidoController(services);
  router.get('/', soloAdmin, pedidos.listar);
  router.post('/', pedidos.crear);
  router.get('/:id', pedidos.obtener);
  router.post('/:id/items', pedidos.agregarItems);
  router.patch('/:id/estado', soloAdmin, pedidos.cambiarEstado);
  return router;
}
