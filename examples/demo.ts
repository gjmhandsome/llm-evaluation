import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { evaluate, regressions, replay, type Model, type Pricing, type Report } from '../src/index.ts';
import { cases } from './cases.ts';

// Illustrative USD rates for the two bundled fixtures only.
const simulatedPricing: Pricing = {inputPerMillion: 1, outputPerMillion: 4};

async function load(id: string, path: URL | string, pricing?: Pricing): Promise<Model> {
  const records: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!Array.isArray(records)) throw new Error('Expected an array');
  const model = replay(id, records, pricing);
  const known = new Set(cases.map(item => item.id));
  if (records.some(record => !known.has(record.id))) throw new Error('Unknown case ID');
  return model;
}

function summary(report: Report): void {
  const accuracy = (100 * report.accuracy).toFixed(2) + '%';
  const tokens = report.usage
    ? report.usage.inputTokens + ' input, ' + report.usage.outputTokens + ' output'
    : 'unknown';
  const cost = report.costUsd === null ? 'unknown' : '$' + report.costUsd.toFixed(6);
  console.log(report.model + ' · ' + report.correct + '/' + report.total + ' (' + accuracy + ') · errors ' + report.errors);
  console.log('  Mean local replay ' + report.meanLatencyMs.toFixed(4) + ' ms');
  console.log('  Tokens ' + tokens + ' · estimated cost ' + cost);
}

async function main(): Promise<void> {
  const {values} = parseArgs({options: {check: {type: 'boolean'}, candidate: {type: 'string'}}});
  const custom = values.candidate !== undefined;
  const baseline = await load('baseline', new URL('./baseline.json', import.meta.url), simulatedPricing);
  const candidate = values.candidate !== undefined
    ? await load('candidate', values.candidate)
    : await load('candidate', new URL('./candidate.json', import.meta.url), simulatedPricing);
  const [before, after] = await evaluate(cases, [baseline, candidate]);
  if (!before || !after) throw new Error('Incomplete comparison');

  console.log('Leafnote · offline replay · local timings only');
  console.log(custom
    ? 'Synthetic baseline. Candidate usage comes from the supplied file. Candidate pricing is unknown.'
    : 'Both models, token counts and prices are synthetic.');
  summary(before);
  summary(after);

  const lost = regressions(before, after);
  // Reverse the comparison to find cases that went from failing to passing.
  const gained = regressions(after, before);
  console.log('Regressions · ' + (lost.join(', ') || 'none'));
  console.log('Improvements · ' + (gained.join(', ') || 'none'));
  for (const row of after.rows) {
    if (row.status === 'error') console.log('Replay error · ' + row.id);
  }
  if (values.check && (lost.length || before.errors || after.errors)) process.exitCode = 1;
}

if (import.meta.main) main().catch(() => {
  console.error('Usage: node examples/demo.ts [--check] [--candidate FILE.json]');
  console.error('Check the file path and supply a JSON array with unique known case IDs and string outputs.');
  process.exitCode = 2;
});
