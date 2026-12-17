import { validBlockPolicy, validStep, type StepReview, type WorkflowBlock } from './configuration';

export function blockThreshold(block: WorkflowBlock) {
  if (block.completion_mode === 'ANY') return 1;
  if (block.completion_mode === 'MINIMUM_N') return block.minimum_required ?? 0;
  return block.steps.length;
}

export function reviewProblem(blocks: WorkflowBlock[], review?: StepReview[]) {
  if (!blocks.length) return 'Hãy thêm bước xử lý đầu tiên.';
  const byId = new Map(review?.map(item => [item.id, item]));
  for (const block of blocks) {
    if (block.id <= 0 || !block.steps.length || !validBlockPolicy(block)) return 'Kiểm tra lại khối “' + block.name + '”.';
    for (const step of block.steps) {
      if (!step.id || !validStep(step)) return 'Kiểm tra lại bước “' + step.step_name + '”.';
      const check = byId.get(step.id);
      if (!check) return 'Chưa có kết quả kiểm tra người xử lý. Hãy kiểm tra lại.';
      if (check.error) return step.step_name + ' · ' + check.error;
      if (!check.required || check.required > check.eligible) return 'Không đủ người xử lý tại bước “' + step.step_name + '”.';
    }
  }
  return null;
}

export function progress(blocks: WorkflowBlock[], review: StepReview[], votes: Record<number, number>) {
  const byId = new Map(review.map(item => [item.id, item]));
  const completed = (id: number) => (votes[id] ?? 0) >= (byId.get(id)?.required ?? Infinity);
  const counts = blocks.map(block => block.steps.filter(step => step.id && completed(step.id)).length);
  const current = blocks.findIndex((block, index) => counts[index] < blockThreshold(block));
  return { counts, completed, current: current < 0 ? blocks.length : current };
}
