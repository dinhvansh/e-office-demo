export type AvailableRequestType = {
  id: number;
  code: string;
  name: string;
  description?: string;
  creation_mode: 'FORM_ONLY' | 'UPLOAD_OR_FORM';
  release_version: number;
};

export type CreatedRequestDraft = { id: number };
