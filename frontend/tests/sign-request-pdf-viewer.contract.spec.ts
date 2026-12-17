import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("sign-request detail uses the internal PDF.js viewer without browser download controls", () => {
  const page = fs.readFileSync(
    path.join(process.cwd(), "app/(dashboard)/sign-requests/[id]/page.tsx"),
    "utf8",
  );

  expect(page).toContain("<SimplePDFViewer");
  expect(page).toContain("previewFields={visiblePreviewFields}");
  expect(page).toContain("awaitingSignedArtifact");
  expect(page).toContain('aria-label="Đang tạo bản PDF đã ký"');
  expect(page).toContain('hasCompletedSigner && !request.document.signed_file_path');
  expect(page).toContain('!completedSignerIds.has(field.assigned_signer_id)');
  expect(page).toContain("xl:grid-cols-12");
  expect(page).toContain("xl:col-span-8");
  expect(page).toContain("<CurrentStepCard");
  expect(page).toContain("<ParticipantCard");
  expect(page).not.toContain("h-[calc(100vh-390px)]");
  expect(page).toContain("<PageHeader");
  expect(page).not.toContain("<iframe");
  expect(page).not.toContain("download={request.document.original_file_name}");

  const viewer = fs.readFileSync(
    path.join(process.cwd(), "components/pdf/PDFCoreViewer.tsx"),
    "utf8",
  );
  expect(viewer).toContain('aria-label="Đi tới trang"');
  expect(viewer).toContain("commitPageInput");
  expect(viewer).toContain("fitMode = 'page'");
  expect(viewer).toContain(
    "viewer.addEventListener('wheel', handleWheel, { passive: false, capture: true })",
  );
  expect(viewer).toContain("[loading, maxScale, minScale, pdfUrl]");
  expect(viewer).toContain("[enableDragPan, loading, pdfUrl]");
  expect(viewer).toContain("ref={viewerRef}");
  expect(viewer).toContain("if (!event.ctrlKey && !event.metaKey) return");
  expect(viewer).toContain(
    "style={{ cursor: enableDragPan ? 'grab' : canvasCursor }}",
  );

  const simpleViewer = fs.readFileSync(
    path.join(process.cwd(), "components/pdf/SimplePDFViewer.tsx"),
    "utf8",
  );
  const signingViewer = fs.readFileSync(
    path.join(process.cwd(), "components/pdf/PDFSigningViewer.tsx"),
    "utf8",
  );
  const fieldEditorViewer = fs.readFileSync(
    path.join(process.cwd(), "components/pdf/PDFCanvasViewer.tsx"),
    "utf8",
  );

  expect(simpleViewer).toContain('fitMode="width"');
  expect(simpleViewer).toContain("h-[62dvh]");
  expect(simpleViewer).toContain("sm:h-[calc(100vh-180px)]");
  expect(simpleViewer).toContain("enableTouchGestures");
  expect(simpleViewer).toContain("compactMobileToolbar");
  expect(simpleViewer).toContain("renderOverlay={");
  expect(simpleViewer).toContain('"Vị trí ký"');
  expect(signingViewer).toContain("fitMode = 'page'");
  expect(fieldEditorViewer).toContain('fitMode="page"');

  const documentFlow = fs.readFileSync(
    path.join(process.cwd(), "app/(dashboard)/documents/[id]/flow/page.tsx"),
    "utf8",
  );
  expect(documentFlow).not.toContain("<WorkflowStatusPanel");
  expect(documentFlow).toContain("xl:grid-cols-[minmax(0,1fr)_360px]");
  expect(documentFlow).toContain("xl:grid-cols-[minmax(0,1fr)_48px]");
  expect(documentFlow).toContain('<TabsTrigger value="workflow"');
  expect(documentFlow).toContain('<TabsTrigger value="discussion"');
  expect(documentFlow).toContain('<TabsTrigger value="attachments"');
  expect(documentFlow).toContain('<TabsTrigger value="history"');
  expect(documentFlow).toContain("setRightPanelCollapsed(true)");

  const approvalDetail = fs.readFileSync(
    path.join(process.cwd(), "app/(dashboard)/approvals/[id]/page.tsx"),
    "utf8",
  );
  expect(approvalDetail).toContain("xl:grid-cols-[minmax(0,1fr)_minmax(340px,32%)]");
  expect(approvalDetail).toContain("lg:grid-cols-[minmax(0,1fr)_48px]");
  expect(approvalDetail).toContain("setRightPanelCollapsed(true)");
  expect(approvalDetail).toContain("<FlowTimeline");
  expect(approvalDetail).toContain("activeApprovalId={approval.id}");
  expect(approvalDetail).toContain("<DossierAttachments");
  expect(approvalDetail).toContain("readOnly={isProcessed}");
  expect(approvalDetail).not.toContain("fetchJson");
  expect(approvalDetail).not.toContain("<WorkflowStatusPanel");
});
