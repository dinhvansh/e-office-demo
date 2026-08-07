import assert from 'node:assert/strict';
import test from 'node:test';
import { WorkflowStepType, WorkflowTaskStatus } from '@prisma/client';
import { buildAvailableActions, type RuntimeExecutionView } from '../src/modules/signRequests/signRequestExecution.view';
import { buildWorkflowProfile } from '../src/modules/signRequests/workflowProfile.policy';
import { signingFieldRequirement } from '../src/modules/signRequests/signingFieldRequirement.policy';

test('workflow profile distinguishes approval-only, sign-only and mixed Runtime V2 flows', () => {
  assert.equal(buildWorkflowProfile([{ step_type: WorkflowStepType.APPROVAL }]).submit_intent, 'APPROVAL_ONLY');
  assert.equal(buildWorkflowProfile([{ step_type: WorkflowStepType.INTERNAL_ELECTRONIC_SIGN }]).submit_intent, 'SIGN_ONLY');
  const usbOnly = buildWorkflowProfile([{ step_type: WorkflowStepType.USB_TOKEN_SIGN }]);
  assert.equal(usbOnly.submit_intent, 'SIGN_ONLY');
  assert.equal(usbOnly.has_usb_token_sign, true);
  const externalOnly = buildWorkflowProfile([{ step_type: WorkflowStepType.EXTERNAL_SIGN }]);
  assert.equal(externalOnly.submit_intent, 'SIGN_ONLY');
  assert.equal(externalOnly.has_external_sign, true);
  const mixed = buildWorkflowProfile([
    { step_type: WorkflowStepType.APPROVAL },
    { step_type: WorkflowStepType.USB_TOKEN_SIGN },
    { step_type: WorkflowStepType.EXTERNAL_SIGN },
  ]);
  assert.equal(mixed.submit_intent, 'APPROVAL_AND_SIGN');
  assert.equal(mixed.has_usb_token_sign, true);
  assert.equal(mixed.has_external_sign, true);
});

function execution(stepType: WorkflowStepType, userId: number): RuntimeExecutionView {
  return {
    instance_id: 1,
    run_number: 1,
    runtime_status: 'ACTIVE',
    started_at: new Date(),
    completed_at: null,
    current_step: { id: 2, order: 1, name: 'Active', step_type: stepType, status: 'ACTIVE' },
    active_actors: [{ participant_id: 3, user_id: userId, name: 'Actor', email: 'actor@example.test' }],
    completed_tasks: 0,
    total_tasks: 1,
    steps: [{
      id: 2,
      order: 1,
      name: 'Active',
      description: null,
      step_type: stepType,
      status: 'ACTIVE',
      due_in_days: 3,
      activated_at: new Date(),
      completed_at: null,
      participants: [{
        id: 3,
        user_id: userId,
        name: 'Actor',
        email: 'actor@example.test',
        organization: null,
        role_label: null,
        task_id: 4,
        task_status: WorkflowTaskStatus.ACTIVE,
        due_at: null,
        acted_at: null,
        signing_method: stepType === WorkflowStepType.APPROVAL ? null : stepType,
      }],
    }],
  };
}

test('available actions come from the active task type and actor', () => {
  const approvalActions = buildAvailableActions({
    requestStatus: 'pending_approval', canManage: false, userId: 11,
    execution: execution(WorkflowStepType.APPROVAL, 11), hasSigning: false,
  });
  assert.deepEqual(approvalActions, ['VIEW', 'APPROVE', 'REJECT']);

  const internalSignActions = buildAvailableActions({
    requestStatus: 'pending_signature', canManage: false, userId: 11,
    execution: execution(WorkflowStepType.INTERNAL_ELECTRONIC_SIGN, 11), hasSigning: true,
  });
  assert.deepEqual(internalSignActions, ['VIEW', 'INTERNAL_SIGN']);
  assert.deepEqual(buildAvailableActions({
    requestStatus: 'pending_signature', canManage: false, userId: 99,
    execution: execution(WorkflowStepType.INTERNAL_ELECTRONIC_SIGN, 11), hasSigning: true,
  }), ['VIEW']);
});

test('draft management actions expose field placement only for signing workflows', () => {
  assert.deepEqual(buildAvailableActions({ requestStatus: 'draft', canManage: true, hasSigning: false }), [
    'VIEW', 'EDIT_DRAFT', 'SEND', 'DELETE_DRAFT',
  ]);
  assert.deepEqual(buildAvailableActions({ requestStatus: 'draft', canManage: true, hasSigning: true }), [
    'VIEW', 'EDIT_DRAFT', 'SEND', 'DELETE_DRAFT', 'PLACE_FIELDS',
  ]);
});

test('field placement requirement follows the current signing method contracts', () => {
  assert.equal(signingFieldRequirement('electronic'), 'OPTIONAL');
  assert.equal(signingFieldRequirement('INTERNAL_ELECTRONIC_SIGN'), 'OPTIONAL');
  assert.equal(signingFieldRequirement('EXTERNAL_SIGN'), 'OPTIONAL');
  assert.equal(signingFieldRequirement('usb_token'), 'EXACTLY_ONE_SIGNATURE');
  assert.equal(signingFieldRequirement('USB_TOKEN_SIGN'), 'EXACTLY_ONE_SIGNATURE');
});
