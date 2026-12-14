import { Router } from 'express';
import { UnauthorizedError } from '../domain/errors.js';

export function crearAuthRouter({ authService }) {
  const router = Router();
  router.post('/login', async (req, res) => {
    res.json(await authService.login(req.body, { ip: req.ip }));
  });
  router.get('/yo', (req, res) => {
    if (!req.usuario) throw new UnauthorizedError();
    res.json(req.usuario);
  });
  return router;
}
