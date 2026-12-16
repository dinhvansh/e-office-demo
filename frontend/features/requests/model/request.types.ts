export type AvailableRequestType = {
  id: number;
  code: string;
  name: string;
  description?: string;
  creation_mode: 'FORM_ONLY' | 'UPLOAD_OR_FORM' | 'UPLOAD_ONLY';
  upload_target: 'document_upload' | 'sign_request' | null;
  release_version: number;
};

export type CreatedRequestDraft = { id: number };
