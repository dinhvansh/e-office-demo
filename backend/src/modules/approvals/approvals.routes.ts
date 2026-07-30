import { Router } from 'express';
import { approvalsController } from './approvals.controller';
import { authGuard } from '../auth/auth.middleware';
import { requirePermission } from '../../middleware/permission';
import { asyncHandler } from '../../core/utils/asyncHandler';

const router = Router();

router.use(authGuard);

// List all approvals
router.get(
  '/',
  requirePermission('approvals', 'read'),
  asyncHandler(approvalsController.list)
);

// Get my pending approvals (MUST be before /:id)
router.get(
  '/my-pending',
  asyncHandler(approvalsController.getMyPending)
);

// Get my combined tasks (approvals + signing) (MUST be before /:id)
router.get(
  '/my-tasks',
  asyncHandler(approvalsController.getMyCombinedTasks)
);

// Get document approvals (MUST be before /:id)
router.get(
  '/document/:documentId',
  requirePermission('documents', 'read'),
  asyncHandler(approvalsController.getDocumentApprovals)
);

router.get(
  '/document/:documentId/workflow',
  requirePermission('documents', 'read'),
  asyncHandler(approvalsController.getWorkflowInstance)
);

// Submit document for approval
router.post(
  '/submit',
  requirePermission('documents', 'update'),
  asyncHandler(approvalsController.submit)
);

// Approval actions
router.get(
  '/:id/comments',
  asyncHandler(approvalsController.listComments)
);

router.post(
  '/:id/comments',
  asyncHandler(approvalsController.addComment)
);

router.post(
  '/:id/approve',
  asyncHandler(approvalsController.approve)
);

router.post(
  '/:id/reject',
  asyncHandler(approvalsController.reject)
);

router.post(
  '/:id/request-info',
  asyncHandler(approvalsController.requestInfo)
);

router.get(
  '/:id/document/view',
  asyncHandler(approvalsController.viewDocument)
);

router.get(
  '/:id/document/download',
  asyncHandler(approvalsController.downloadDocument)
);

// Get approval by ID (MUST be last among GET routes)
router.get(
  '/:id',
  asyncHandler(approvalsController.getById)
);

export default router;
