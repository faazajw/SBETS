import { Router } from 'express';
import {
  listCategories,
  createCategory,
  renameCategory,
  removeCategory,
} from '../services/categoryService.js';

export function categoryRoutes(deps) {
  const router = Router();

  router.get('/categories', async (req, res) => {
    const items = await listCategories(deps, req.user);
    res.json({ categories: items });
  });

  router.post('/categories', async (req, res) => {
    const cat = await createCategory(deps, req.user, req.body ?? {});
    res.status(201).json({ category: cat });
  });

  router.patch('/categories/:id', async (req, res) => {
    const cat = await renameCategory(deps, req.user, req.params.id, req.body ?? {});
    res.json({ category: cat });
  });

  router.delete('/categories/:id', async (req, res) => {
    await removeCategory(
      deps, req.user, req.params.id, req.query.replacementId ?? null);
    res.status(204).end();
  });

  return router;
}