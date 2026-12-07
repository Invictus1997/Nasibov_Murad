import { asyncHandler } from '../../utils/httpError.js';
import { createReport, listReports, closeReport } from './reports.service.js';

// POST /api/reports -> 201
export const create = asyncHandler(async (req, res) => {
  const report = await createReport(req.user, req.body);
  res.status(201).json({ report });
});

// GET /api/admin/reports?status=
export const list = asyncHandler(async (req, res) => {
  res.json(await listReports(req.query));
});

// PATCH /api/admin/reports/:id
export const close = asyncHandler(async (req, res) => {
  const report = await closeReport(req.user, req.params.id, req.body.status);
  res.json({ report });
});
