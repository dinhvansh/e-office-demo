import { CheckCircle, PenTool, CalendarClock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusTag } from '@/components/ui/status-tag';
import { actionable, type Task } from '../model/inbox';

function TaskStatus({ task }: { task: Task }) {
  const approval = task.task_type === 'approval';
  switch (task.status) {
    case 'skipped': return <StatusTag status="Bỏ qua" variant="default" />;
    case 'rejected': return <StatusTag status="Từ chối" variant="danger" />;
    case 'approved': return <StatusTag status="Đã duyệt" variant="success" />;
    case 'completed':
    case 'signed': return <StatusTag status="Đã ký" variant="success" />;
    case 'request_info':
    case 'info_requested': return <StatusTag status="Yêu cầu bổ sung" variant="info" />;
    case 'pending':
    case 'otp_sent': return <StatusTag status={approval ? 'Chờ duyệt' : 'Chờ ký'} variant={approval ? 'pending' : 'info'} />;
    default: return <StatusTag status="Đang cập nhật" variant="default" />;
  }
}

export function TaskList({ tasks, onOpen }: { tasks: Task[]; onOpen: (task: Task) => void }) {
  return (
    <table aria-label="Danh sách công việc" className="block w-full table-fixed text-left text-sm lg:table">
      <thead className="hidden border-y border-slate-100 bg-slate-50 text-xs text-slate-500 lg:table-header-group">
        <tr>
          <th scope="col" className="px-4 py-3 font-medium">Tài liệu</th>
          <th scope="col" className="w-[19%] px-2 py-3 font-medium">Bước xử lý</th>
          <th scope="col" className="w-[18%] px-2 py-3 font-medium">Chủ tài liệu</th>
          <th scope="col" className="w-[15%] px-2 py-3 font-medium">Trạng thái</th>
          <th scope="col" className="w-36 px-4 py-3 text-right font-medium">Thao tác</th>
        </tr>
      </thead>
      <tbody className="block divide-y divide-slate-100 lg:table-row-group">
        {tasks.map(task => {
          const approval = task.task_type === 'approval';
          const Icon = approval ? CheckCircle : PenTool;
          const canAct = actionable(task);
          const target = approval ? task.task_id : task.sign_request_id;
          const step = approval ? task.workflow_step || 'Phê duyệt' : task.signing_order ? 'Lượt ký ' + task.signing_order : 'Ký tài liệu';
          const owner = task.owner?.full_name || task.owner?.email || 'Chưa cập nhật';
          return (
            <tr key={task.task_type + '-' + task.task_id} tabIndex={target ? 0 : undefined}
              onClick={() => target && onOpen(task)}
              onKeyDown={event => {
                if (!target || event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
                event.preventDefault();
                onOpen(task);
              }}
              className={'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 p-3 [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 sm:p-4 lg:table-row ' +
                (target ? 'cursor-pointer hover:bg-blue-50/40' : '')}>
              <td className="col-span-2 min-w-0 lg:px-4 lg:py-3.5">
                <div className="flex items-start gap-3">
                  <span className={'grid h-10 w-10 shrink-0 place-items-center rounded-xl ' +
                    (approval ? 'bg-orange-50 text-orange-600' : 'bg-blue-50 text-blue-600')}>
                    <Icon className="h-5 w-5" aria-hidden />
                    <span className="sr-only">{approval ? 'Phê duyệt' : 'Ký tài liệu'}</span>
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold leading-5 text-slate-900">{task.document_title || 'Chưa đặt tên'}</p>
                    <p className="mt-1 text-xs text-slate-500">{[task.document_number || '#' + task.document_id, task.document_type?.name].filter(Boolean).join(' · ')}</p>
                  </div>
                </div>
              </td>
              <td className="col-span-2 min-w-0 text-xs text-slate-600 lg:px-2 lg:py-3 lg:text-sm">
                <span className="lg:sr-only">Bước xử lý · </span>{step}
                {task.due_date && canAct && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-700">
                  <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                  <time dateTime={task.due_date}>Hạn {new Date(task.due_date).toLocaleDateString('vi-VN')}</time>
                </p>}
              </td>
              <td className="col-span-2 min-w-0 text-xs text-slate-600 lg:px-2 lg:py-3 lg:text-sm">
                <span className="sr-only">Chủ tài liệu · </span>{owner}
                <span className="lg:hidden"> · </span>
                <time dateTime={task.created_at} className="text-xs text-slate-500 lg:mt-1 lg:block">
                  <span className="sr-only">Ngày tạo </span>{new Date(task.created_at).toLocaleDateString('vi-VN')}
                </time>
              </td>
              <td className="min-w-0 lg:px-2 lg:py-3">
                <TaskStatus task={task} />
                {task.status === 'skipped' && <p className="mt-1 text-xs text-slate-500">Không còn cần xử lý vì quy trình đã đạt điều kiện hoàn tất.</p>}
              </td>
              <td className="text-right lg:px-4 lg:py-3">
                <Button size="sm" variant={canAct ? 'default' : 'outline'} disabled={!target}
                  onClick={event => { event.stopPropagation(); onOpen(task); }}
                  className="h-11 w-28 whitespace-nowrap px-2 lg:h-9">
                  {canAct && <Icon className="mr-1.5 h-4 w-4" />}
                  {canAct ? (approval ? 'Phê duyệt' : 'Ký ngay') : 'Xem'}
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
