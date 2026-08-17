import type { MessageShape } from "../../types";
import { archive as vi } from "../vi/archive";

export const archive = {
  "archive.title": "Archive",
  "archive.description": "Archived documents",
  "archive.searchPlaceholder": "Search documents",
  "archive.emptyTitle": "Archive is empty",
  "archive.emptyDescription": "There are no archived documents.",
  "archive.previousStatus": "Previous status",
  "archive.archivedAt": "Archived at",
  "archive.request": "Signing request",
  "archive.restore.title": "Restore document",
  "archive.restore.description": "The document will return to Cancelled. Previous workflows, approvals, and signing sessions will not be reactivated.",
  "archive.restore.success": "Restored to Cancelled",
  "archive.restore.error": "Unable to restore the document",
  "archive.restore.target": "document",
  "archive.delete.action": "Delete permanently",
  "archive.delete.title": "Permanently delete document",
  "archive.delete.description": "Only a Super Admin can do this. The document, workflow history, signatures, and attachments will be permanently deleted and cannot be recovered.",
  "archive.delete.success": "Document permanently deleted",
  "archive.delete.error": "Unable to permanently delete the document",
  "archive.delete.target": "archived document",
} satisfies MessageShape<typeof vi>;
