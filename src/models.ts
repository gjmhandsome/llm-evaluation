import type { EvalCase, Model, ModelResponse, Pricing, ReplayRecord, Row, Usage } from './types.ts';

export function checkIds(items: readonly { id: string }[]): void {
  if (!Array.isArray(items)) throw new TypeError('Expected an array of records');
  const seen = new Set<string>();
  for (const item of items) {
    if (typeof item?.id !== 'string' || !item.id.trim() || /[\r\n]/.test(item.id)) {
      throw new TypeError('Expected a nonempty ID');
    }
    if (seen.has(item.id)) throw new Error('Duplicate ID');
    seen.add(item.id);
  }
}

function rates(pricing?: Pricing): Pricing | undefined {
  if (pricing === undefined) return undefined;
  const { inputPerMillion, outputPerMillion } = pricing;
  if (![inputPerMillion, outputPerMillion].every(n => Number.isFinite(n) && n >= 0)) {
    throw new RangeError('Expected finite, nonnegative prices per million tokens');
  }
  return Object.freeze({ inputPerMillion, outputPerMillion });
}

function response(value: ModelResponse): ModelResponse {
  if (typeof value?.output !== 'string') throw new TypeError('Expected a text output');
  if (value.usage === undefined) return { output: value.output };
  const { inputTokens, outputTokens } = value.usage;
  if (![inputTokens, outputTokens].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new RangeError('Expected nonnegative integer token counts');
  }
  return { output: value.output, usage: Object.freeze({ inputTokens, outputTokens }) };
}

/** Capture model settings before invoking any potentially expensive callback. */
export function prepare(model: Model): Model {
  if (typeof model.generate !== 'function') throw new TypeError('Expected a model callback');
  return { id: model.id, pricing: rates(model.pricing), generate: model.generate.bind(model) };
}

export function replay(id: string, records: readonly ReplayRecord[], pricing?: Pricing): Model {
  checkIds([{ id }]);
  checkIds(records);
  const byId = new Map(records.map(row => [row.id, Object.freeze(response(row))]));
  return {
    id, pricing: rates(pricing),
    generate(_prompt, caseId, signal) {
      signal.throwIfAborted();
      const record = byId.get(caseId);
      if (!record) throw new Error('Missing replay record');
      return record;
    },
  };
}

export function cost(usage: Usage | null, pricing?: Pricing): number | null {
  if (!usage || !pricing) return null;
  const amount = (usage.inputTokens * pricing.inputPerMillion
    + usage.outputTokens * pricing.outputPerMillion) / 1_000_000;
  return Number.isFinite(amount) ? amount : null;
}

/** Measure the individual call, including waiting for async adapters, before scoring. */
export async function measure(sample: EvalCase, model: Model, timeoutMs: number): Promise<Row> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Deadline reached'));
      controller.abort();
    }, timeoutMs);
  });
  const start = performance.now();
  try {
    const raw = await Promise.race([model.generate(sample.prompt, sample.id, controller.signal), deadline]);
    const latencyMs = performance.now() - start;
    // A synchronous callback can block the timer until after its return.
    if (latencyMs >= timeoutMs) controller.abort();
    controller.signal.throwIfAborted();
    const result = response(raw);
    const usage = result.usage ?? null;
    return {
      ...sample, output: result.output, latencyMs, usage, costUsd: cost(usage, model.pricing),
      status: result.output.trim() === sample.expected.trim() ? 'pass' : 'fail',
    };
  } catch {
    // Transport diagnostics may contain prompts, headers or provider response bodies.
    const latencyMs = performance.now() - start;
    if (latencyMs >= timeoutMs && !controller.signal.aborted) controller.abort();
    return {
      ...sample, status: 'error', output: null, latencyMs,
      usage: null, costUsd: null,
      error: controller.signal.aborted ? 'Model call timed out' : 'Model call failed',
    };
  } finally {
    clearTimeout(timer);
  }
}
