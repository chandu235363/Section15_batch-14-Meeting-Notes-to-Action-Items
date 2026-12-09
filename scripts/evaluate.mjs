import { readFile } from 'node:fs/promises';
import { extractWithProvider } from '../lib/provider.mjs';

const cases = JSON.parse(await readFile(new URL('../data/samples.json', import.meta.url), 'utf8'));
if (!process.env.OPENAI_API_KEY) {
  console.error('Set OPENAI_API_KEY before running the live evaluation. Unit tests do not need an API key.');
  process.exitCode = 1;
} else {
const normalize = (value) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const fields = ['task', 'owner', 'due_date', 'source_quote', 'kind'];
let expectedTotal = 0;
let predictedTotal = 0;
let exactItems = 0;
const fieldCorrect = Object.fromEntries(fields.map((field) => [field, 0]));
const fieldCompared = Object.fromEntries(fields.map((field) => [field, 0]));

for (const sample of cases) {
  process.stdout.write(`Evaluating: ${sample.label} ... `);
  const result = await extractWithProvider({ notes: sample.notes, title: sample.label });
  const expected = sample.expected;
  const predicted = result.items;
  expectedTotal += expected.length;
  predictedTotal += predicted.length;
  const used = new Set();

  for (const actual of predicted) {
    const index = expected.findIndex((item, i) => !used.has(i) && normalize(item.task) === normalize(actual.task));
    if (index < 0) continue;
    used.add(index);
    const target = expected[index];
    for (const field of fields) {
      fieldCompared[field] += 1;
      const same = field === 'task'
        ? normalize(target[field]) === normalize(actual[field])
        : (target[field] ?? null) === (actual[field] ?? null);
      if (same) fieldCorrect[field] += 1;
    }
    if (fields.every((field) => field === 'task' ? normalize(target[field]) === normalize(actual[field]) : (target[field] ?? null) === (actual[field] ?? null))) exactItems += 1;
  }
  console.log(`${predicted.length} predicted / ${expected.length} expected`);
}

const precision = predictedTotal ? exactItems / predictedTotal : (expectedTotal === 0 ? 1 : 0);
const recall = expectedTotal ? exactItems / expectedTotal : (predictedTotal === 0 ? 1 : 0);
console.log('\nExact item metrics (task + owner + due date + source quote + kind all match):');
console.log(`  Precision: ${(precision * 100).toFixed(1)}% (${exactItems}/${predictedTotal} predicted)`);
console.log(`  Recall:    ${(recall * 100).toFixed(1)}% (${exactItems}/${expectedTotal} expected)`);
console.log('Field accuracy among predictions paired by normalized task:');
for (const field of fields) {
  const accuracy = fieldCompared[field] ? fieldCorrect[field] / fieldCompared[field] : 1;
  console.log(`  ${field.padEnd(12)} ${(accuracy * 100).toFixed(1)}% (${fieldCorrect[field]}/${fieldCompared[field]})`);
}
}
