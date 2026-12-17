import type { DocumentRecord } from "@/lib/types";

export type LibraryFilters = { page: number; limit: number; searchQuery: string; documentTypeFilter: string };
type LibraryResponse = {
  documents: DocumentRecord[];
  pagination?: { page: number; limit: number; total: number; totalPages: number };
};

export function listLibrary(fetchJson: <T>(path: string) => Promise<T>, filters: LibraryFilters) {
  const { page, limit, searchQuery, documentTypeFilter } = filters;
  // Current revisions include both repository documents and completed workflows.
  let url = `/documents?page=${page}&limit=${limit}&current_only=true`;
  if (searchQuery) url += `&search=${encodeURIComponent(searchQuery)}`;
  if (documentTypeFilter && documentTypeFilter !== "all") url += `&document_type_id=${encodeURIComponent(documentTypeFilter)}`;
  return fetchJson<LibraryResponse>(url);
}

export function downloadLibraryFile(fetchMedia: (path: string) => Promise<Blob>, id: number) {
  return fetchMedia(`/documents/${id}/download`);
}
