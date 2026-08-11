import { Router } from 'express';
import * as controller from '../controllers/document.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize, authorizeAny, requireOwnershipOr } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import { findOwnerId } from '../services/document.service.js';
import {
  createDocumentSchema,
  updateDocumentSchema,
  listDocumentsQuerySchema,
  idParamSchema,
} from '../schemas/document.schema.js';

const router = Router();
router.use(authenticate);

// Documents are where the ownership layer is demonstrated: the role check and
// the row-ownership check are separate gates and both have to open.
router.get(
  '/',
  authorizeAny(PERMISSIONS.DOCUMENT_READ_ANY, PERMISSIONS.DOCUMENT_READ_OWN),
  validate({ query: listDocumentsQuerySchema }),
  controller.list,
);

router.post(
  '/',
  authorize(PERMISSIONS.DOCUMENT_CREATE),
  validate({ body: createDocumentSchema }),
  controller.create,
);

router.get(
  '/:id',
  validate({ params: idParamSchema }),
  requireOwnershipOr({
    anyPermission: PERMISSIONS.DOCUMENT_READ_ANY,
    ownPermission: PERMISSIONS.DOCUMENT_READ_OWN,
    loadOwnerId: (req) => findOwnerId(req.params.id),
  }),
  controller.detail,
);

router.patch(
  '/:id',
  validate({ params: idParamSchema, body: updateDocumentSchema }),
  requireOwnershipOr({
    anyPermission: PERMISSIONS.DOCUMENT_UPDATE_ANY,
    ownPermission: PERMISSIONS.DOCUMENT_UPDATE_OWN,
    loadOwnerId: (req) => findOwnerId(req.params.id),
  }),
  controller.update,
);

router.delete(
  '/:id',
  validate({ params: idParamSchema }),
  requireOwnershipOr({
    anyPermission: PERMISSIONS.DOCUMENT_DELETE_ANY,
    ownPermission: PERMISSIONS.DOCUMENT_DELETE_OWN,
    loadOwnerId: (req) => findOwnerId(req.params.id),
  }),
  controller.remove,
);

export default router;
