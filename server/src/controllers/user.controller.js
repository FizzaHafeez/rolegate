import { asyncHandler } from '../lib/errors.js';
import * as userService from '../services/user.service.js';
import { listAudit } from '../services/audit.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await userService.listUsers(req.validatedQuery));
});

export const detail = asyncHandler(async (req, res) => {
  res.json({ user: await userService.getUserById(req.params.id) });
});

export const stats = asyncHandler(async (_req, res) => {
  res.json(await userService.workforceStats());
});

/**
 * The actor is req.user — assembled by authenticate() from the database.
 * req.body contributes exactly one value: the new role, already validated
 * against the enum by Zod.
 */
export const changeRole = asyncHandler(async (req, res) => {
  const user = await userService.changeUserRole({
    actor: req.user,
    targetId: req.params.id,
    role: req.body.role,
    ip: req.ip,
  });
  res.json({ user });
});

export const changeStatus = asyncHandler(async (req, res) => {
  const user = await userService.changeUserStatus({
    actor: req.user,
    targetId: req.params.id,
    status: req.body.status,
    ip: req.ip,
  });
  res.json({ user });
});

export const remove = asyncHandler(async (req, res) => {
  res.json(await userService.deleteUser({ actor: req.user, targetId: req.params.id, ip: req.ip }));
});

export const audit = asyncHandler(async (req, res) => {
  res.json(await listAudit(req.validatedQuery));
});
