import type {
  RuntimeExecutionSummary,
  SignRequestAvailableAction,
  WorkflowProfile,
} from "@/lib/sign-request-runtime";

export type SignRequestListItem = {
  id: number;
  status: string;
  flow_state?: string;
  created_at: string;
  document: {
    id: number;
    title: string | null;
    original_file_name: string;
    document_number: string | null;
    document_type: string | null;
    owner: { id: number; full_name: string | null; email: string };
  };
  workflow_profile: WorkflowProfile;
  execution_summary: RuntimeExecutionSummary | null;
  available_actions: SignRequestAvailableAction[];
  progress: {
    total: number;
    signed: number;
    rejected: number;
    pending: number;
    percentage: number;
    kind?: "approval" | "signing";
  };
};

export type ListResponse = {
  sign_requests: SignRequestListItem[];
  summary: {
    total: number;
    draft: number;
    active: number;
    completed: number;
    artifact_failed: number;
    rejected: number;
    awaiting_me: number;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
};

export type RequestFilters = {
  filter: string;
  search: string;
  stepType: string;
  documentTypeId: string;
  createdFrom: string;
  createdTo: string;
  page: number;
  limit: number;
};
