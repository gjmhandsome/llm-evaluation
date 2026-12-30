# Verifying the evaluation toolkit

A clean installation on Node 26.15.1 passed `npm run verify` with 15 tests, strict type checks and a local replay. No inference requests or actual charges were involved.

| Command | Expected outcome |
| --- | --- |
| `node examples/demo.ts` | Both fixtures score 5/6. The candidate loses v1-format and gains v2-images. Exit 0. |
| `node examples/demo.ts --check` | The same per-case regression triggers exit 1 despite unchanged aggregate accuracy. |
| `node examples/demo.ts --candidate examples/baseline.json --check` | No regressions. The custom candidate price is unknown. Exit 0. |

The [library suite](../tests/evaluate.test.mjs) checks ordering by ID, reference changes, latency, failure accounting, model timeouts, unknown usage, explicit zero rates, unsafe totals and input validation. The [CLI checks](../tests/demo.test.mjs) run child processes without provider credentials and cover both decisions and invalid files.

The rate calculation uses stated USD per million input and output tokens. Replaying the example takes local CPU time only. A live provider may use other pricing tiers or charge for a failed request. Unknown usage remains unknown.
