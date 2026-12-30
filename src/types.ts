/** The scorer retains the expected text. Models receive the prompt and case ID. */
export interface EvalCase {
  readonly id: string;
  readonly prompt: string;
  readonly expected: string;
}

export interface Usage {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** USD per million tokens, supplied separately for each model. */
export interface Pricing {
  readonly inputPerMillion: number;
  readonly outputPerMillion: number;
}

export interface ModelResponse {
  readonly output: string;
  /** Omit usage when the source provides no reliable counts. */
  readonly usage?: Usage;
}

export interface ReplayRecord extends ModelResponse {
  readonly id: string;
}

export interface Model {
  readonly id: string;
  readonly pricing?: Pricing;
  generate(prompt: string, caseId: string, signal: AbortSignal): ModelResponse | Promise<ModelResponse>;
}

export interface EvalOptions {
  readonly timeoutMs?: number;
}

export interface Row extends EvalCase {
  readonly status: 'pass' | 'fail' | 'error';
  readonly output: string | null;
  readonly latencyMs: number;
  readonly usage: Usage | null;
  readonly costUsd: number | null;
  readonly error?: string;
}

export interface Report {
  readonly model: string;
  readonly pricing: Pricing | null;
  readonly rows: readonly Row[];
  readonly total: number;
  readonly correct: number;
  readonly errors: number;
  /** Correct cases divided by all attempted cases, including errors. */
  readonly accuracy: number;
  readonly meanLatencyMs: number;
  /** A total is null when any constituent measurement is unavailable. */
  readonly usage: Usage | null;
  readonly costUsd: number | null;
}
