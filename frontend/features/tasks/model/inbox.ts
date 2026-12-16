export interface Task {
  task_type: 'approval' | 'signing';
  task_id: number;
  sign_request_id?: number;
  document_id: number;
  document_number: string;
  document_title: string;
  document_type: { id: number; name: string; code: string };
  owner: { id: number; email: string; full_name: string };
  status: string;
  workflow_step?: string;
  signing_order?: number;
  created_at: string;
  due_date?: string;
  next_action?: string;
  skip_reason?: string | null;
}

export type TaskPage = {
  tasks: Task[];
  pagination: { total: number; totalPages: number };
  statistics: { total: number; approval_pending: number; signing_pending: number; completed: number };
};

export const defaults = {
  search: '', taskType: '', view: 'all', documentTypeId: '',
  sortBy: 'created_at', sortOrder: 'desc', page: 1, limit: 10,
};

export function actionable(task: Task) {
  return task.task_type === 'approval'
    ? task.next_action === 'REVIEW_APPROVAL' && task.status === 'pending'
    : task.next_action === 'SIGN_NOW' && ['pending', 'otp_sent'].includes(task.status);
}
