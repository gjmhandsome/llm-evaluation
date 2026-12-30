import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import { evaluate, regressions, replay, type EvalCase, type ReplayRecord } from './src/index.ts';

const usage = 'Usage: node compare.ts [--json] [--check] (BUNDLE.json | - | --cases FILE --baseline FILE --candidate FILE)';
const limit = 4 * 1024 * 1024;

async function read(path: string): Promise<unknown> {
  const stream = path === '-' ? process.stdin : createReadStream(path);
  const parts: Buffer[] = [];
  let bytes = 0;
  for await (const data of stream) {
    if ((bytes += data.length) > limit) throw new Error();
    parts.push(data);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));
}

function group(value:unknown, keys:string[]): asserts value is Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).length !== keys.length || !keys.every(k => Object.hasOwn(value,k))) throw new Error();
}

function validate(value:unknown): asserts value is {
  cases: EvalCase[]; baseline: ReplayRecord[]; candidate: ReplayRecord[];
} {
  group(value,['cases','baseline','candidate']);
  if (!Array.isArray(value.cases) || !value.cases.length || value.cases.length > 10000) throw new Error();
  const ids = new Set<string>();
  for (const row of value.cases) {
    group(row,['id','prompt','expected']);
    if (typeof row.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(row.id)
        || ids.has(row.id) || typeof row.prompt !== 'string' || !row.prompt.trim()
        || typeof row.expected !== 'string' || !row.expected.trim()) throw new Error();
    ids.add(row.id);
  }
  for (const rows of [value.baseline,value.candidate]) {
    if (!Array.isArray(rows) || rows.length !== ids.size) throw new Error();
    const remaining = new Set(ids);
    for (const row of rows) {
      const hasUsage = row && Object.hasOwn(row, 'usage');
      group(row,hasUsage ? ['id','output','usage'] : ['id','output']);
      if (typeof row.id !== 'string' || !remaining.delete(row.id) || typeof row.output !== 'string') throw new Error();
      if (hasUsage) group(row.usage,['inputTokens','outputTokens']);
    }
  }
}

export async function compare(input: unknown) {
  validate(input);
  const [before, after] = await evaluate(input.cases,[replay('baseline',input.baseline), replay('candidate',input.candidate)]);
  const lost = regressions(before!,after!);
  const gained = regressions(after!,before!);
  const errors = before!.errors + after!.errors;
  const cases = before!.rows.map((row,i) => ({
    id:row.id, baseline:row.status, candidate:after!.rows[i]!.status,
  }));
  return {total:cases.length, baseline:before!.correct, candidate:after!.correct, regressions:lost, improvements:gained,
    errors, pass:lost.length === 0 && !errors, cases};
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals:true, options:{
    cases:{type:'string'}, baseline:{type:'string'}, candidate:{type:'string'},
    json:{type:'boolean'}, check:{type:'boolean'}, help:{type:'boolean',short:'h'},
  }});
  if (values.help) return console.log(usage + '\nCompare exact trimmed answers by ID. --check fails on a lost pass or an evaluation error.');
  const paths = [values.cases,values.baseline,values.candidate];
  let input: unknown;
  if (paths.every(p => p === undefined) && positionals.length === 1) {
    input = await read(positionals[0]!);
  } else if (!positionals.length && paths.every(Boolean) && paths.filter(p => p === '-').length <= 1) {
    const [cases,baseline,candidate] = await Promise.all(paths.map(p => read(p!)));
    input = {cases,baseline,candidate};
  } else throw new Error();
  const result = await compare(input);
  if (values.json) console.log(JSON.stringify(result));
  else {
    console.log('Baseline ' + result.baseline + '/' + result.total + ' · Candidate ' + result.candidate + '/' + result.total);
    console.log('Regressions (' + result.regressions.length + ') · ' + (result.regressions.join(', ') || 'none'));
    console.log('Improvements (' + result.improvements.length + ') · ' + (result.improvements.join(', ') || 'none'));
    console.log('Regression check · ' + (result.pass ? 'pass' : 'fail') + ' · ' + result.errors + ' evaluation errors');
  }
  if (values.check && !result.pass) process.exitCode = 1;
}

if (import.meta.main) main().catch(() => {
  console.error('Invalid input. Use UTF-8 JSON up to 4 MiB per file and the same unique case IDs in all three lists.\n' + usage);
  process.exitCode = 2;
});
