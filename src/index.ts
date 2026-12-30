import { checkIds, cost, measure, prepare } from './models.ts';
import type { EvalCase, EvalOptions, Model, Report, Row, Usage } from './types.ts';

export type * from './types.ts';
export { replay } from './models.ts';

function questions(cases: readonly EvalCase[]): EvalCase[] {
  checkIds(cases);
  if (!cases.length) throw new Error('At least one question is required');
  return cases.map(({ id, prompt, expected }) => {
    if (typeof prompt !== 'string' || !prompt.trim() || typeof expected !== 'string' || !expected.trim()) {
      throw new TypeError('Expected nonempty prompt and reference answer');
    }
    return { id, prompt, expected };
  });
}

function totalUsage(rows: readonly Row[]): Usage | null {
  let inputTokens = 0, outputTokens = 0;
  for (const row of rows) {
    if (!row.usage) return null;
    inputTokens += row.usage.inputTokens;
    outputTokens += row.usage.outputTokens;
  }
  if (!Number.isSafeInteger(inputTokens) || !Number.isSafeInteger(outputTokens)) return null;
  return { inputTokens, outputTokens };
}

export async function evaluate(
  cases: readonly EvalCase[], models: readonly Model[], { timeoutMs = 30_000 }: EvalOptions = {},
): Promise<readonly Report[]> {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new RangeError('Invalid model timeout');
  }
  const samples = questions(cases);
  checkIds(models);
  if (!models.length) throw new Error('At least one model is required');
  const reports: Report[] = [];
  // Run the same ordered cases sequentially for each model, without sharing timing windows.
  for (const model of models.map(prepare)) {
    const rows: Row[] = [];
    for (const sample of samples) rows.push(await measure(sample, model, timeoutMs));
    const total = rows.length;
    const correct = rows.filter(row => row.status === 'pass').length;
    const errors = rows.filter(row => row.status === 'error').length;
    const meanLatencyMs = rows.reduce((sum, row) => sum + row.latencyMs, 0) / total;
    const usage = totalUsage(rows);
    reports.push({
      model: model.id, pricing: model.pricing ?? null, rows, total, correct, errors,
      accuracy: correct / total, meanLatencyMs, usage, costUsd: cost(usage, model.pricing),
    });
  }
  return reports;
}

/** Compare identical questions by ID. Preserve baseline order in the result. */
export function regressions(baseline: Report, candidate: Report): readonly string[] {
  questions(baseline.rows);
  questions(candidate.rows);
  const byId = new Map(candidate.rows.map(row => [row.id, row]));
  if (byId.size !== baseline.rows.length) throw new Error('Incompatible case sets');
  const lost: string[] = [];
  for (const row of baseline.rows) {
    const other = byId.get(row.id);
    if (!other || row.prompt !== other.prompt || row.expected !== other.expected) {
      throw new Error('Incompatible case sets');
    }
    if (!['pass', 'fail', 'error'].includes(row.status) || !['pass', 'fail', 'error'].includes(other.status)) {
      throw new TypeError('Invalid row status');
    }
    if (row.status === 'pass' && other.status !== 'pass') lost.push(row.id);
  }
  return lost;
}
