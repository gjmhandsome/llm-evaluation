# Compare recorded results

Use this CLI to check exact answers, routing labels or source coordinates. It compares saved outputs offline. It does not send prompts, run a model or estimate inference time.

```sh
node compare.ts examples/retrieval.json
node compare.ts --json examples/retrieval.json
node compare.ts --check examples/retrieval.json
```

The last command deliberately exits with 1. Both runs scored 6/12. Requiring every query term stopped three unsupported responses while losing three supported ones. [See how retrieval produced those results](https://github.com/gjmhandsome/rag-engineering/tree/main/experiments/holdout).

| Baseline to candidate | IDs |
| --- | --- |
| Pass to fail | force-markdown, local-file, preview-v1 |
| Fail to pass | encrypt-output, alphabetical, embedded |

## Bring your own data

Save a JSON file with these three arrays. Each case must have a unique ID, a prompt and an expected string. Predictions may appear in any order. Each prediction list must cover exactly the same IDs once.

```json
{
  "cases": [
    {"id": "format", "prompt": "Default export format?", "expected": "Markdown"},
    {"id": "images", "prompt": "Image export flag?", "expected": "--images"}
  ],
  "baseline": [
    {"id": "format", "output": "Markdown"},
    {"id": "images", "output": "--attachments"}
  ],
  "candidate": [
    {"id": "images", "output": "--images"},
    {"id": "format", "output": "JSON"}
  ]
}
```

Pass the file directly or save each array as a separate JSON file. A single hyphen reads one stream from stdin.

```sh
node compare.ts --json results.json
node compare.ts --check --cases cases.json --baseline old.json --candidate new.json
node ../rag-engineering/experiments/holdout/evaluate.ts --comparison | node compare.ts -
```

The third example expects the retrieval repository next to this one. [The bundled file](../examples/retrieval.json) is its exported comparison. The twelve prompts refer to a fictional notebook application. The predicted values are source coordinates or a refusal label. The supplied labels are checked only after the retrieval runs.

## Report and limits

- `--check` fails on a lost pass or an evaluation error. Improvements never cancel a regression. An unchanged imperfect baseline passes this check. A minimum accuracy requirement would be a separate policy.
- Exit 0 means a report was produced, or that a requested check passed. Exit 1 means a requested check failed. Exit 2 indicates a usage, file or schema error. Incomplete recordings are invalid input. This is stricter than the teaching demo, which can show a model error for a missing row.
- Text and JSON summaries expose IDs, counts and statuses only. Prompts, expected values and outputs stay out of the report. The input itself still contains all three. Use non-sensitive IDs.
- Input limits are 4 MiB of UTF-8 per file and 1–10,000 cases. IDs begin with an ASCII letter or digit. They can contain letters, digits, periods, underscores and hyphens up to 96 characters. A prediction may include a `usage` object with nonnegative safe integers `inputTokens` and `outputTokens`.
- The scorer trims external whitespace and compares case-sensitive text. A matching label cannot prove the recording used the right prompt. Confirm the source versions and question IDs before running a comparison.
