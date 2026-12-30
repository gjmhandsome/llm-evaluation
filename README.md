# LLM Evaluation Toolkit

**Would you ship a model change if accuracy stayed at 5 out of 6?**

The candidate in this example fixes the image flag for Leafnote v2 but gives v1 users the wrong export format. Overall accuracy hides that trade. This TypeScript toolkit compares answers by case ID, records elapsed time and estimates cost when usage and prices are available.

The bundled demo replays **two fictional models** on six short questions. The answers, token counts and prices are hand-written teaching fixtures. The timer measures local replay work. No live model is called.

## Compare your own results

[Bring three JSON arrays](docs/compare.md) or run this comparison from the repository root with Node.js 24.12+. No installation is needed.

```sh
node compare.ts examples/retrieval.json
```

This file comes from [two retrieval policies](https://github.com/gjmhandsome/rag-engineering/tree/main/experiments/holdout) running on the same twelve questions. Both score **6/12**. A stricter rule fixes three unsupported responses but loses three correct citations. Add `--check` to fail on those regressions or `--json` to get IDs and statuses without printing the prompts and answers.

## Run the six-question teaching example

Use Node.js 24.12+ with native TypeScript support. The demo needs no packages, credentials or network connection after checkout.

```sh
git clone https://github.com/gjmhandsome/llm-evaluation.git
cd llm-evaluation
node examples/demo.ts
```

Read the two changed rows alongside the [case list](examples/cases.ts), [baseline](examples/baseline.json) and [candidate](examples/candidate.json).

| Case | Expected | Baseline | Candidate | Change |
| --- | --- | --- | --- | --- |
| `v1-format` | `Markdown` | `Markdown` | `JSON` | Regression |
| `v2-images` | `--images` | `--attachments` | `--images` | Improvement |

Each prompt includes both versions of a short manual for Leafnote, a fictional command-line notebook. The scorer keeps the target separate. It trims surrounding whitespace and checks exact text, including case. All six attempts count toward accuracy, including errors.

### Read the measurements

One local run with Node.js 26.15.1 produced the following report.

| Replay | Accuracy | Errors | Mean local call | Synthetic input / output tokens | Simulated USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 5/6 | 0 | 0.0141 ms | 127 / 12 | $0.000175 |
| Candidate | 5/6 | 0 | 0.0034 ms | 127 / 10 | $0.000167 |

The times vary with each run. They include the in-memory lookup and callback overhead. They say nothing about the speed of a model service. The [demo](examples/demo.ts) applies illustrative prices of $1 per million input tokens and $4 per million output tokens. No money was spent. Missing usage makes the combined usage and cost unknown.

## Catch the regression

Run these commands separately. The first comparison deliberately fails. The second uses unchanged output as a control.

```sh
node examples/demo.ts --check
node examples/demo.ts --candidate examples/baseline.json --check
```

| Exit code | Meaning |
| --- | --- |
| 0 | The report ran successfully. With `--check`, there were no new regressions or evaluation errors. |
| 1 | With `--check`, a previous pass became a failure or an error, or a report included an error. |
| 2 | Check the arguments, file path and JSON records. |

A case that stays wrong can still pass the comparison. If a release requires a minimum accuracy, enforce that separately in the application.

## How scoring works

```mermaid
flowchart LR
  cases[Prompts and stable IDs] --> run[Time each call]
  records[Replay files or model adapters] --> run
  run --> rows[Score answers and record errors]
  targets[Expected answers] --> rows
  rows --> reports[Accuracy, latency, usage and cost]
  reports --> diff[Compare the same cases by ID]
  diff --> check[Report regressions and improvements]
```

The [evaluator](src/index.ts) keeps one row per model and question. The [architecture notes](docs/architecture.md) cover error handling, per-call timeouts and comparison rules. A comparison requires matching IDs, prompts and expected text. Changing the order of the rows is safe.

## Compare your own recordings

1. Collect responses to the exact prompts in [cases.ts](examples/cases.ts) using your own approved workflow. Keep the case definitions and recording together.
2. Start with a copy of [candidate.json](examples/candidate.json). Supply one record per case with the original `id` and a string `output`. Include `usage` only when the provider reports reliable counts.
3. Run `node examples/demo.ts --candidate ./my-results.json --check`. The baseline remains the bundled fixture. Imported output receives no default price. The CLI prints case IDs and aggregate metrics while keeping raw output out of the console.

One record in the JSON array looks like this.

```json
{"id":"v1-format","output":"Markdown","usage":{"inputTokens":20,"outputTokens":2}}
```

The sample counts are synthetic. A missing case becomes an evaluation error. Unknown or duplicate IDs make the file invalid. Replaying by ID cannot establish which prompt produced a recording, so verify the prompt version when importing results.

To print the input IDs and prompts without the answer key, run this command from the repository root.

```sh
node --input-type=module <<'JS'
import { cases } from './examples/cases.ts';
console.log(JSON.stringify(cases.map(({ id, prompt }) => ({ id, prompt })), null, 2));
JS
```

For programmatic use, implement [`Model.generate(prompt, caseId, signal)`](src/types.ts) and pass the adapter to `evaluate`. Return text with optional token counts, and honor the abort signal. Reports can contain prompts and outputs. Review them before sharing.

## Verification and scope

```sh
npm ci --ignore-scripts
npm run verify
```

Verification runs strict TypeScript checks, the [tests](tests/) and the default demo. The fixtures exercise the scoring rules. Six short answers cannot establish general model quality or service performance. Exact matching also penalizes valid paraphrases.

[AgentLab](https://github.com/gjmhandsome/agentlab) orchestrates tasks. An application can adapt an approved AgentLab output to this toolkit's model interface for comparison. The two repositories have no runtime dependency on each other.

The next experiment is to repeat each case on a larger, versioned dataset, then compare per-case stability and latency distributions. Add a separately reviewed rubric before applying the scorer to open-ended answers.

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
