import { Router } from 'express';
import * as controller from '../controllers/user.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import {
  listUsersQuerySchema,
  idParamSchema,
  changeRoleSchema,
  changeStatusSchema,
  auditQuerySchema,
} from '../schemas/user.schema.js';

const router = Router();

// Identity is established once for the whole router; every route below still
// declares the specific permission it needs.
router.use(authenticate);

router.get(
  '/',
  authorize(PERMISSIONS.USER_READ_ANY),
  validate({ query: listUsersQuerySchema }),
  controller.list,
);

router.get('/stats', authorize(PERMISSIONS.USER_READ_ANY), controller.stats);

router.get(
  '/audit',
  authorize(PERMISSIONS.AUDIT_READ),
  validate({ query: auditQuerySchema }),
  controller.audit,
);

router.get(
  '/:id',
  authorize(PERMISSIONS.USER_READ_ANY),
  validate({ params: idParamSchema }),
  controller.detail,
);

router.patch(
  '/:id/role',
  authorize(PERMISSIONS.USER_UPDATE_ROLE),
  validate({ params: idParamSchema, body: changeRoleSchema }),
  controller.changeRole,
);

router.patch(
  '/:id/status',
  authorize(PERMISSIONS.USER_UPDATE_STATUS),
  validate({ params: idParamSchema, body: changeStatusSchema }),
  controller.changeStatus,
);

router.delete(
  '/:id',
  authorize(PERMISSIONS.USER_DELETE),
  validate({ params: idParamSchema }),
  controller.remove,
);

export default router;
