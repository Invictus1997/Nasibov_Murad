import { asyncHandler } from '../../utils/httpError.js';
import * as service from './admin.service.js';

export const listUsers = asyncHandler(async (req, res) => {
  res.json(await service.listUsers(req.query));
});

export const banUser = asyncHandler(async (req, res) => {
  res.json({ user: await service.setBanned(req.user, req.params.id, true) });
});

export const unbanUser = asyncHandler(async (req, res) => {
  res.json({ user: await service.setBanned(req.user, req.params.id, false) });
});

export const setRole = asyncHandler(async (req, res) => {
  res.json({ user: await service.setRole(req.user, req.params.id, req.body.role) });
});

// Фабрика обробників: hide('tracks', true) -> обробник для POST /tracks/:id/hide
export const hide = (table, hidden) =>
  asyncHandler(async (req, res) => {
    res.json(await service.setHidden(table, req.params.id, hidden));
  });
