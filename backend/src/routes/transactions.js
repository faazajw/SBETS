import { Router } from 'express';
import {
  createTransaction, listTransactions, getTransaction, updateTransaction, deleteTransaction,
} from '../services/transactionService.js';

// Protected routes: mount AFTER requireAuth.
export function transactionRoutes(deps) {
  const router = Router();

  router.post('/transactions', async (req, res) => {
    res.status(201).json(await createTransaction(deps, req.user, req.body));
  });
  router.get('/transactions', async (req, res) => {
    res.json(await listTransactions(deps, req.user, req.query));
  });
  router.get('/transactions/:id', async (req, res) => {
    res.json(await getTransaction(deps, req.user, req.params.id));
  });
  router.patch('/transactions/:id', async (req, res) => {
    res.json(await updateTransaction(deps, req.user, req.params.id, req.body));
  });
  router.delete('/transactions/:id', async (req, res) => {
    res.json(await deleteTransaction(deps, req.user, req.params.id));
  });

  return router;
}