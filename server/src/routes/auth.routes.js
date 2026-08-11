import { Router } from 'express';
import * as controller from '../controllers/auth.controller.js';
import { validate } from '../middleware/validate.js';
import { authenticate, optionalAuth } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { loginLimiter, registerLimiter } from '../middleware/rateLimit.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
} from '../schemas/auth.schema.js';

const router = Router();

router.post('/register', registerLimiter, validate({ body: registerSchema }), controller.register);
router.post('/login', loginLimiter, validate({ body: loginSchema }), controller.login);
router.post('/refresh', controller.refresh);
// optionalAuth, not authenticate: logging out with an already-expired session
// must still clear cookies and revoke the row. It runs so the audit entry knows
// who left, without making a valid session a precondition for leaving.
router.post('/logout', optionalAuth, controller.logout);
router.get('/csrf', controller.csrf);
router.get('/matrix', controller.matrix);

router.get(
  '/me',
  authenticate,
  authorize(PERMISSIONS.PROFILE_READ_SELF),
  controller.me,
);

router.patch(
  '/me',
  authenticate,
  authorize(PERMISSIONS.PROFILE_UPDATE_SELF),
  validate({ body: updateProfileSchema }),
  controller.updateProfile,
);

router.post(
  '/me/password',
  authenticate,
  authorize(PERMISSIONS.PROFILE_UPDATE_SELF),
  validate({ body: changePasswordSchema }),
  controller.changePassword,
);

export default router;
