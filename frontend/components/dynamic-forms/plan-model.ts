export type Field = { key: string; type: string; label?: string; sensitive?: boolean; result_type?: string; computed?: boolean };
export type WorkflowStep = { id: number; step_name?: string; name?: string };
export type WorkflowBlock = { id: number; block_order: number; name: string; completion_mode: string; minimum_required?: number | null; steps: WorkflowStep[] };
export type Workflow = { id: number; name: string; blocks?: WorkflowBlock[] };
export type Release = {
  id: number;
  version_no: number;
  status: 'DRAFT' | 'PUBLISHED' | 'RETIRED';
  lock_version: number;
  base_workflow_id?: number | null;
  form_schema_version_id?: number | null;
  form_workflow_plan_version_id?: number | null;
};
export type FormVersion = { id: number; compiled_schema_json?: { field_catalog?: Field[]; definition?: { sections: { fields: Array<Field & { children?: Field[] }> }[] } } | null };
export type Operand = { kind: 'FIELD'; field: string } | { kind: 'CONSTANT'; value: unknown };
export type ConditionRow = { kind: 'ROW'; left: { field: string }; operator: string; right?: Operand; row_condition?: ConditionGroup };
export type ConditionGroup = { kind: 'GROUP'; connector: 'AND' | 'OR'; items: Array<ConditionRow | ConditionGroup> };
export type StepPolicy = { allowed_assignment_types: string[]; allowed_department_ids: number[]; allowed_role_codes: string[]; allow_self: boolean; minimum_assignees: number; maximum_assignees: number };
export type BlockAction = { kind: 'BLOCK'; source_block_id: number; assignment_mode?: 'LOCKED' | 'SELECT_BEFORE_SUBMIT'; assignment_policy?: { steps: Record<string, StepPolicy> } };
export type ConditionAction = { kind: 'CONDITION'; id: string; condition: ConditionGroup; if_yes: PlanAction[]; if_no: PlanAction[] };
export type PlanAction = BlockAction | ConditionAction;
export type PlanDefinition = { version: 1; actions: PlanAction[] };
export type PlanVersion = { id: number; version_no: number; status: string; lock_version: number; definition_json: PlanDefinition; compiled_plan_json?: unknown; plan_hash?: string | null };
export type TestResult = { result_summary: Array<{ condition_id: string; result: boolean }>; resolved_block_ids: number[]; evidence: unknown[] };


export const operators: Record<string, string> = {
  EQ: 'Bằng', NE: 'Khác', GT: 'Lớn hơn', GTE: 'Lớn hơn hoặc bằng', LT: 'Nhỏ hơn', LTE: 'Nhỏ hơn hoặc bằng',
  IS_TRUE: 'Có', IS_FALSE: 'Không', IS_EMPTY: 'Để trống', BETWEEN: 'Trong khoảng', BEFORE: 'Trước', AFTER: 'Sau',
  IN: 'Thuộc danh sách', NOT_IN: 'Ngoài danh sách', CONTAINS: 'Có chứa', STARTS_WITH: 'Bắt đầu bằng', ENDS_WITH: 'Kết thúc bằng',
  ANY_ROW_MATCHES: 'Có dòng thỏa mãn', ALL_ROWS_MATCH: 'Mọi dòng thỏa mãn', COUNT: 'Số dòng bằng',
};

export function catalog(schema: FormVersion['compiled_schema_json']): Field[] {
  const labels = new Map(schema?.definition?.sections.flatMap(section =>
    section.fields.flatMap(field => [field, ...(field.children ?? [])])).map(field => [field.key, field.label]));
  return (schema?.field_catalog ?? []).map(field => ({
    ...field, label: labels.get(field.key) ?? field.label,
    computed: field.type === 'COMPUTED',
    type: field.type === 'COMPUTED' && field.result_type === 'NUMBER' ? 'NUMBER' : field.type,
  }));
}

export function describe(group: ConditionGroup, fields: Field[]): string {
  const name = (key: string) => fields.find(field => field.key === key)?.label || key;
  return group.items.map(item => {
    if (item.kind === 'GROUP') return '(' + describe(item, fields) + ')';
    const value = item.right?.kind === 'FIELD' ? name(item.right.field) : item.right?.value;
    const operand = typeof value === 'number' ? value.toLocaleString('vi-VN') : String(value ?? '');
    return [name(item.left.field), operators[item.operator]?.toLowerCase() ?? item.operator, operand,
      item.row_condition && describe(item.row_condition, fields)].filter(Boolean).join(' ');
  }).join(group.connector === 'AND' ? ' và ' : ' hoặc ') || 'Chọn trường và cách so sánh';
}

export type Path = Array<number | 'if_yes' | 'if_no'>;
export function branchAt(actions: PlanAction[], path: Path): PlanAction[] {
  if (!path.length) return actions;
  const [index, side, ...rest] = path;
  const parent = actions[Number(index)];
  return parent?.kind === 'CONDITION' && side !== undefined && typeof side !== 'number'
    ? branchAt(parent[side], rest) : [];
}

export function replaceBranch(actions: PlanAction[], path: Path, next: PlanAction[]): PlanAction[] {
  if (!path.length) return next;
  const [index, side, ...rest] = path;
  return actions.map((action, i) => i === index && action.kind === 'CONDITION' && typeof side === 'string'
    ? { ...action, [side]: replaceBranch(action[side], rest, next) } : action);
}
