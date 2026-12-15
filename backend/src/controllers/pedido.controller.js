import { verificarComensalPropio } from '../middlewares/auth.js';

/** Pedidos: creación desde el celular y consulta o cambio de estado desde el panel. */
export function crearPedidoController({ pedidoService }) {
  return {
    async crear(req, res) {
      verificarComensalPropio(req.usuario, req.body?.comensalId);
      const { pedido, creado } = await pedidoService.crear(req.body, { claveIdempotencia: req.get('Idempotency-Key') });
      res.status(creado ? 201 : 200).location(`/api/pedidos/${pedido.id}`).json(pedido);
    },
    async listar(req, res) {
      res.json(await pedidoService.listar({ mesaId: req.query.mesaId, estado: req.query.estado }));
    },
    async obtener(req, res) {
      const pedido = await pedidoService.obtener(req.params.id);
      verificarComensalPropio(req.usuario, pedido.comensalId);
      res.json(pedido);
    },
    async agregarItems(req, res) {
      verificarComensalPropio(req.usuario, (await pedidoService.obtener(req.params.id)).comensalId);
      res.json(await pedidoService.agregarItems(req.params.id, req.body, { claveIdempotencia: req.get('Idempotency-Key') }));
    },
    async cambiarEstado(req, res) {
      res.json(await pedidoService.cambiarEstado(req.params.id, req.body));
    },
  };
}
