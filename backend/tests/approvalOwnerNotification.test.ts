import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { outboxDeliveryService } from "../src/modules/outbox/outboxDelivery.service";
import { workflowRuntimeService } from "../src/modules/workflows/workflowRuntime.service";

const originalEnqueueEmail = outboxDeliveryService.enqueueEmail;

afterEach(() => {
  outboxDeliveryService.enqueueEmail = originalEnqueueEmail;
});

for (const action of ["approved", "rejected"] as const) {
  test(`${action} approval notifies and emails the document owner`, async () => {
    const notifications: unknown[] = [];
    const emails: unknown[] = [];
    const tx = {
      document_approvals: {
        findFirst: async () => ({
          id: 12,
          approver: { full_name: "Người duyệt", email: "approver@example.test" },
          document: {
            id: 30,
            title: "Tờ trình kiểm thử",
            original_file_name: "test.pdf",
            document_number: "TT-09082026",
            owner: { id: 7, full_name: "Người tạo", email: "owner@example.test" },
          },
        }),
      },
      notifications: { create: async (input: unknown) => notifications.push(input) },
    };
    outboxDeliveryService.enqueueEmail = async (_db, input) => { emails.push(input); };

    await (workflowRuntimeService as any).notifyDocumentOwnerOfApprovalAction(tx, {
      approvalId: 12,
      tenantId: 3,
      action,
      comment: "Đã kiểm tra",
    });

    assert.equal(notifications.length, 1);
    assert.equal((notifications[0] as any).data.user_id, 7);
    assert.equal((notifications[0] as any).data.type, action === "approved" ? "approval_approved" : "approval_rejected");
    assert.equal(emails.length, 1);
    assert.equal((emails[0] as any).template, "approval_action");
    assert.equal((emails[0] as any).data.recipientEmail, "owner@example.test");
    assert.equal((emails[0] as any).deduplicationKey, `approval-action-email:12:${action}`);
  });
}
