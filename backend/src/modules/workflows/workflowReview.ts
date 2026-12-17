import { prisma } from '../../config/prisma';
import type { WorkflowsRepository } from './workflows.repository';
import { requiredCompletionCount } from './workflowCompletionPolicy';

type Template = NonNullable<Awaited<ReturnType<WorkflowsRepository['findById']>>>;

// No participant identities leave this check. Submission still resolves the actual
// creator's manager and external signer, then snapshots the active participants.
export async function reviewWorkflow(workflow: Template, tenantId: number) {
  const assignments = workflow.steps.flatMap(step => step.assignments);
  const departmentIds = assignments.flatMap(a => a.department_id ? [a.department_id] : []);
  const positionIds = assignments.flatMap(a => a.position_id ? [a.position_id] : []);
  const departments = departmentIds.length ? await prisma.departments.findMany({
    where: { tenant_id: tenantId, id: { in: departmentIds } }, select: { id: true, manager_id: true },
  }) : [];
  const managers = new Map(departments.map(d => [d.id, d.manager_id]));
  const ids = [...assignments.flatMap(a => a.user_id ? [a.user_id] : []),
    ...departments.flatMap(d => d.manager_id ? [d.manager_id] : [])];
  const users = await prisma.users.findMany({
    where: { tenant_id: tenantId, status: 'active', OR: [{ id: { in: ids } }, { position_id: { in: positionIds } }] },
    select: { id: true, position_id: true },
  });
  const active = new Set(users.map(user => user.id));
  const members = new Map<number, number[]>();
  for (const user of users) {
    if (!user.position_id) continue;
    const group = members.get(user.position_id) ?? [];
    group.push(user.id);
    members.set(user.position_id, group);
  }

  const steps = workflow.steps.map(step => {
    const participants = new Set<number>();
    let error: string | null = null;
    let manager = false;
    const external = step.step_type === 'EXTERNAL_SIGN';
    if (external && (step.assignments.length !== 1 || step.assignments[0].assignment_type !== 'EXTERNAL_PLACEHOLDER')) {
      error = 'Cần đúng một người ký ngoài hệ thống.';
    }
    for (const a of step.assignments) {
      if (external) continue;
      if (a.assignment_type === 'MANAGER') { manager = true; continue; }
      if (a.assignment_type === 'POSITION') {
        const group = members.get(a.position_id ?? -1) ?? [];
        if (!group.length) error = 'Chức danh chưa có người đang hoạt động.';
        group.forEach(id => participants.add(id));
        continue;
      }
      const id = a.assignment_type === 'DEPARTMENT' ? managers.get(a.department_id ?? -1)
        : a.assignment_type === 'USER' ? a.user_id : null;
      if (id && active.has(id)) participants.add(id);
      else error = a.assignment_type === 'DEPARTMENT'
        ? 'Phòng ban chưa có trưởng phòng đang hoạt động.' : 'Người xử lý không tồn tại hoặc đã ngừng hoạt động.';
    }
    // A manager may coincide with a named participant. Show the upper bound and
    // defer that identity check to submission, when the actual creator is known.
    const eligible = external ? 1 : participants.size + Number(manager);
    let required = 0;
    try {
      required = requiredCompletionCount({ completionMode: step.completion_mode, minimumRequired: step.minimum_required, eligibleCount: eligible });
    } catch {
      error ??= eligible ? 'Số người khác nhau không đạt mức tối thiểu.' : 'Chưa có người xử lý.';
    }
    return { id: step.id, eligible, required, manager, external, error };
  });
  return { steps };
}
