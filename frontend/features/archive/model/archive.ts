export type ArchivedDocument = {
  id: number;
  title: string | null;
  original_file_name?: string | null;
  document_number: string | null;
  previous_status: string | null;
  archived_at: string | null;
  archive_reason?: string | null;
  revision_no?: number;
  sign_request?: { id: number } | null;
};

export type ArchiveAction = "restore" | "delete";
export type ArchiveTarget = { item: ArchivedDocument; action: ArchiveAction };
export const archiveName = (item: ArchivedDocument) => item.title || item.original_file_name || "#" + item.id;
