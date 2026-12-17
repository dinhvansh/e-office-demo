import type { ListResponse, RequestFilters } from "../model/requestList";

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export function listRequests(fetchJson: FetchJson, filters: RequestFilters) {
  const { filter, page, limit, search, stepType, documentTypeId, createdFrom, createdTo } = filters;
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (filter !== "all") params.set("status", filter);
  if (search.trim()) params.set("search", search.trim());
  if (stepType !== "all") params.set("step_type", stepType);
  if (documentTypeId !== "all")
    params.set("document_type_id", documentTypeId);
  if (createdFrom)
    params.set(
      "created_from",
      new Date(`${createdFrom}T00:00:00`).toISOString(),
    );
  if (createdTo)
    params.set(
      "created_to",
      new Date(`${createdTo}T23:59:59.999`).toISOString(),
    );
  return fetchJson<ListResponse>(`/sign-requests/my-requests?${params}`);
}

export function listRequestTypes(fetchJson: FetchJson) {
  return fetchJson<Array<{ id: number; name: string; is_active: boolean }>>("/document-types?purpose=sign_request");
}

export function cancelRequest(fetchJson: FetchJson, id: number, reason: string) {
  return fetchJson(`/sign-requests/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
}

export function removeRequest(fetchJson: FetchJson, id: number) {
  return fetchJson(`/sign-requests/${id}`, { method: "DELETE" });
}

export function remindRequest(fetchJson: FetchJson, id: number) {
  return fetchJson(`/sign-requests/${id}/remind`, { method: "POST" });
}

export function retryRequestArtifact(fetchJson: FetchJson, id: number) {
  return fetchJson(`/sign-requests/${id}/retry-artifact`, { method: "POST" });
}
