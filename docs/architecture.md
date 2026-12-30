# Measuring a change on the same questions

The [Leafnote example](../examples/demo.ts) compares two sets of teaching responses on a fixed [case list](../examples/cases.ts). An improvement on one case can hide a regression on another when you look only at overall accuracy. Keep the rows so you can compare the same question across runs.

```mermaid
flowchart TD
  cases[Questions with IDs and expected answers] --> validate[Validate the comparison]
  models[Named model callbacks and optional rates] --> validate
  validate --> call[Time each model and case]
  call --> replay[Look up a replay record by case ID]
  call --> adapter[Or call an application adapter]
  replay --> row[Score the response or record an error]
  adapter --> row
  row --> report[Aggregate one report per model]
  report --> match[Match rows by ID and verify question and target]
  match --> diff[Find previously passing cases that now fail or error]
  diff --> gate[Return case IDs to the CLI or CI check]
```

## Input and scoring

Each [evaluation case](../src/types.ts) has a stable ID, a prompt and an expected string. The [evaluator](../src/index.ts) calls each model with the prompt, case ID and an abort signal. It keeps the reference answer for scoring. The bundled [replay adapter](../src/models.ts) looks up outputs by ID. Store the exact case list alongside a recording because a response by itself cannot establish which prompt produced it.

| Row status | Condition | Effect on accuracy |
| --- | --- | --- |
| `pass` | Output and expected text match after trimming surrounding whitespace. Case and internal spacing matter. | Adds one to numerator and denominator. |
| `fail` | A valid text response differs from the target, including an empty response. | Adds one to the denominator. |
| `error` | A call fails, times out, returns invalid data or lacks a replay record. | Adds one to the denominator and the separate error count. |

Accuracy is `correct / total`. Every model gets the same denominator. Empty datasets and duplicate case IDs are invalid. The replay constructor rejects malformed records before evaluation. A missing record instead produces a row error when its ID is requested. Exact match works best with short answers where spelling and formatting are part of the task. A meaningful paraphrase can still fail this scorer.

## Timing, tokens and prices

The evaluator visits models and questions sequentially. Each row records elapsed milliseconds for the attempted call. Mean latency divides the sum of these observations by **all attempts**, including errors. A fast error can lower the mean. Read it alongside the error count. Local replay measures lookup and callback overhead. To study service latency, repeat the evaluation using an authorized application adapter under controlled conditions.

The default timeout is 30 seconds per call. Set `timeoutMs` in the third argument to `evaluate` to change it. Forward the supplied signal to cancellable operations. A timer cannot interrupt CPU-bound work on the same event loop or reverse a request already sent.

Rates belong to the model and use USD per million tokens. For a row with both counts and both rates, the estimate is

```text
costUsd = (inputTokens × inputPerMillion + outputTokens × outputPerMillion) / 1,000,000
```

- A wrong answer can still consume tokens. Include its reported usage in totals.
- With missing usage or a failed call, the row's usage and cost are `null`. The model's combined usage and cost also become `null`. Known measurements remain visible on the other rows.
- With counts but no rates, token totals remain available and the cost stays `null`. A reported zero has a different meaning from unknown usage.
- The example uses synthetic counts and prices. The formula covers only the two stated rates. Caching, tiered pricing, retries and provider-specific charges may require additional accounting.

## Check a regression even when accuracy is unchanged

Run this self-contained example from the repository root. It uses two synthetic callbacks, local data and a deliberately missing usage measurement.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { evaluate, regressions, replay } from './src/index.ts';

const cases = [
  { id: 'old', prompt: 'Leafnote v1 default format?', expected: 'Markdown' },
  { id: 'new', prompt: 'Leafnote v2 default format?', expected: 'JSON' },
];
const pricing = { inputPerMillion: 1, outputPerMillion: 2 };
const usage = { inputTokens: 10, outputTokens: 1 };
const baseline = replay('baseline', [
  { id: 'old', output: 'Markdown', usage },
  { id: 'new', output: 'Markdown', usage },
], pricing);
const candidate = {
  id: 'candidate',
  pricing,
  generate: (_prompt, caseId) => caseId === 'new'
    ? { output: 'JSON', usage }
    : { output: 'JSON' },
};
const [before, after] = await evaluate(cases, [baseline, candidate]);
assert.equal(before.accuracy, 0.5);
assert.equal(after.accuracy, before.accuracy);
assert.deepEqual(before.usage, { inputTokens: 20, outputTokens: 2 });
assert.equal(after.costUsd, null);
assert.deepEqual(regressions(before, after), ['old']);
console.log('Regression detected on the v1 question.');
JS
```

`regressions` verifies that both reports cover the same case IDs with identical prompts and expected strings. Row order may differ. Any transition from `pass` to `fail` or `error` returns that case ID, even if another case improves. The example CLI's `--check` flag exits with code 1 for a detected regression or any row error in either report. A consistently wrong answer alone cannot trigger this check. Add a minimum accuracy requirement in the host if a release needs one.

## Supplying recorded or live outputs

The [baseline](../examples/baseline.json) and [candidate](../examples/candidate.json) illustrate the JSON record format. Replace synthetic outputs with an authorized recording using the same case IDs and prompts. Omit the optional usage object whenever counts are unknown. The demo accepts an external file with `--candidate`.

For a live integration, implement `Model.generate` in the host application and return text plus available token counts. Keep provider configuration outside reports. Rows contain prompts, targets and returned text, so review those fields before sharing an evaluation. The bundled walkthrough performs no network requests.
