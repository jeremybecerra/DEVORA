import { verificarComensalPropio } from '../middlewares/auth.js';

/** Registro y consulta de comensales. */
export function crearComensalController({ comensalService, authService }) {
  return {
    async registrar(req, res) {
      const comensal = await comensalService.registrar(req.body);
      // El token identifica al comensal en las rutas nuevas (cuenta, modalidad de pago).
      res.status(201).location(`/api/comensales/${comensal.id}`).json({ ...comensal, token: authService.tokenComensal(comensal) });
    },
    async cuenta(req, res) {
      res.set('Cache-Control', 'no-store').json(await comensalService.cuenta(req.usuario, req.params.id));
    },
    async cambiarModalidad(req, res) {
      res.json(await comensalService.cambiarModalidad(req.usuario, req.params.id, req.body));
    },
    async obtener(req, res) {
      const comensal = await comensalService.obtener(req.params.id);
      verificarComensalPropio(req.usuario, comensal.id);
      res.json(comensal);
    },
  };
}
