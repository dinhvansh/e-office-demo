import type { ArchivedDocument } from "../model/archive";

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export function listArchived(fetchJson: FetchJson, search: string) {
  const suffix = search ? "?search=" + encodeURIComponent(search) : "";
  return fetchJson<{ documents: ArchivedDocument[] }>("/archive/documents" + suffix);
}

export function restoreArchived(fetchJson: FetchJson, id: number) {
  return fetchJson<{ status: "completed" | "cancelled" }>(`/archive/documents/${id}/restore`, { method: "POST" });
}

export function deleteArchived(fetchJson: FetchJson, id: number) {
  return fetchJson<unknown>(`/archive/documents/${id}/permanent`, { method: "DELETE" });
}
