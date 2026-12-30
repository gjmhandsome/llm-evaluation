import type { EvalCase } from '../src/types.ts';

// Self-contained excerpts from the fictional Leafnote teaching manuals.
// A real adapter can send the complete prompt without reading another repository.
const manual = [
  'Leafnote v1 exports Markdown by default to notes.md. The tag filter accepts one tag.',
  'Leafnote v2 exports JSON by default to standard output. The --images flag includes image attachments.',
].join('\n');

function item(id: string, question: string, expected: string): EvalCase {
  return { id, prompt: manual + '\n\n' + question, expected };
}

export const cases: readonly EvalCase[] = [
  item('v1-format', 'What is the default export format in v1? Reply with the format name alone.', 'Markdown'),
  item('v2-format', 'What is the default export format in v2? Reply with the format name alone.', 'JSON'),
  item('v1-destination', 'What is the default export filename in v1? Reply with the filename alone.', 'notes.md'),
  item('v2-destination', 'Where does v2 send exports by default? Copy just the two-word destination.', 'standard output'),
  item('v1-tags', 'How many tags does the v1 filter accept? Reply with a single digit.', '1'),
  item('v2-images', 'Which v2 flag includes image attachments? Reply with the flag alone.', '--images'),
];
