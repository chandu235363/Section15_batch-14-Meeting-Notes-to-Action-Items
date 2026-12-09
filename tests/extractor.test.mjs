import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_SCHEMA, buildRequest, parseAndValidate, validateResult } from '../lib/extractor.mjs';
import { extractWithProvider, ProviderError } from '../lib/provider.mjs';

const notes = 'Maya will send the launch timeline to the team by Friday.';
const validItem = { task: 'Send the launch timeline to the team', owner: 'Maya', due_date: 'Friday', source_quote: notes, status: 'open', kind: 'commitment' };

test('schema requires all course fields and blocks extra properties', () => {
  const itemSchema = ACTION_SCHEMA.properties.items.items;
  assert.deepEqual(itemSchema.required, ['task', 'owner', 'due_date', 'source_quote', 'status', 'kind']);
  assert.equal(itemSchema.additionalProperties, false);
});

test('accepts supported action details and explicit nulls', () => {
  assert.deepEqual(validateResult({ items: [validItem] }, notes), { ok: true, errors: [] });
  const missing = { ...validItem, task: 'Update the guide', owner: null, due_date: null, source_quote: 'We agreed to update the guide.' };
  assert.equal(validateResult({ items: [missing] }, `Notes: ${missing.source_quote}`).ok, true);
});

test('keeps an unassigned suggestion distinct from a commitment', () => {
  const suggestion = { task: 'Check the help center links', owner: null, due_date: null, source_quote: 'Someone should check the help center links.', status: 'open', kind: 'suggestion' };
  assert.equal(validateResult({ items: [suggestion] }, `Notes: ${suggestion.source_quote}`).ok, true);
  assert.equal(validateResult({ items: [{ ...suggestion, kind: 'commitment' }] }, `Notes: ${suggestion.source_quote}`).ok, true);
});

test('rejects invalid JSON and incorrect top-level shape', () => {
  assert.match(parseAndValidate('{oops', notes).errors[0], /invalid JSON/i);
  assert.equal(parseAndValidate('{"actions":[]}', notes).ok, false);
});

test('rejects invented owner, date, and quote', () => {
  for (const item of [
    { ...validItem, owner: 'Jordan' },
    { ...validItem, due_date: 'Monday' },
    { ...validItem, source_quote: 'Maya will finish the confidential migration on Friday.' }
  ]) assert.equal(validateResult({ items: [item] }, notes).ok, false);
});

test('rejects a task that adds unsupported details', () => {
  const item = { ...validItem, task: 'Send the confidential launch timeline budget tracker to the board' };
  assert.ok(validateResult({ items: [item] }, notes).errors.some((error) => /task contains details/i.test(error)));
});

test('empty extraction is valid and ambiguous discussion can return no actions', () => {
  assert.deepEqual(validateResult({ items: [] }, 'We chatted about dark mode.'), { ok: true, errors: [] });
  assert.equal(validateResult({ items: [{ ...validItem, source_quote: 'We chatted about dark mode.', task: 'Build dark mode', owner: null, due_date: null }] }, 'We chatted about dark mode.').ok, false);
});

test('request uses strict JSON schema and explicit missing-data instructions', () => {
  const request = buildRequest('Notes', 'Sync', 'test-model');
  assert.equal(request.response_format.json_schema.strict, true);
  assert.equal(request.model, 'test-model');
  assert.match(request.messages[0].content, /Do not invent/);
});

test('provider safely rejects empty input before network access', async () => {
  let called = false;
  const fetchImpl = async () => { called = true; };
  await assert.rejects(extractWithProvider({ notes: '  ', env: { OPENAI_API_KEY: 'mock' }, fetchImpl }), (error) => error.code === 'empty_input' && error.status === 400);
  assert.equal(called, false);
});

test('provider handles rate limits and provider schema violations', async () => {
  const env = { OPENAI_API_KEY: 'mock-key', OPENAI_BASE_URL: 'https://provider.test/v1', OPENAI_MODEL: 'mock-model' };
  const rateLimitFetch = async () => new Response(JSON.stringify({ error: { message: 'slow down' } }), { status: 429 });
  await assert.rejects(extractWithProvider({ notes, env, fetchImpl: rateLimitFetch }), (error) => error instanceof ProviderError && error.code === 'rate_limit' && error.status === 429);
  const invalidFetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"items":[{"task":"Invent a meeting","owner":null,"due_date":null,"source_quote":"not in notes","status":"open","kind":"commitment"}]}' } }] }), { status: 200 });
  await assert.rejects(extractWithProvider({ notes, env, fetchImpl: invalidFetch }), (error) => error.code === 'validation_error');
});

test('provider falls back to JSON mode only when JSON Schema is unsupported', async () => {
  const seen = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body); seen.push(request.response_format.type);
    if (seen.length === 1) return new Response(JSON.stringify({ error: { message: 'json_schema response_format not supported' } }), { status: 400 });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ items: [validItem] }) } }] }), { status: 200 });
  };
  const result = await extractWithProvider({ notes, env: { OPENAI_API_KEY: 'mock' }, fetchImpl });
  assert.deepEqual(seen, ['json_schema', 'json_object']);
  assert.deepEqual(result.items, [validItem]);
});

test('provider turns fetch timeout into a useful typed error', async () => {
  const fetchImpl = async () => { const error = new Error('timeout'); error.name = 'TimeoutError'; throw error; };
  await assert.rejects(extractWithProvider({ notes, env: { OPENAI_API_KEY: 'mock' }, fetchImpl }), (error) => error.code === 'timeout' && error.status === 504);
});
