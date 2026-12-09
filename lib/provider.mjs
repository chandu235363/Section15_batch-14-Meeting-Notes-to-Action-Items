import { buildRequest, extractResponseText, parseAndValidate } from './extractor.mjs';

export class ProviderError extends Error {
  constructor(message, status = 502, code = 'provider_error') { super(message); this.status = status; this.code = code; }
}

export async function extractWithProvider({ notes, title = '', env = process.env, fetchImpl = fetch }) {
  if (typeof notes !== 'string' || !notes.trim()) throw new ProviderError('Meeting notes are required.', 400, 'empty_input');
  if (!env.OPENAI_API_KEY) throw new ProviderError('Server is missing OPENAI_API_KEY.', 503, 'configuration_error');
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  let endpoint;
  try { endpoint = new URL(`${base}/chat/completions`); }
  catch { throw new ProviderError('OPENAI_BASE_URL must be a valid URL.', 500, 'configuration_error'); }
  const timeout = Math.max(1000, Number(env.REQUEST_TIMEOUT_MS) || 20000);
  let response;
  let body;
  try {
    const send = (structured) => fetchImpl(endpoint, {
      method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildRequest(notes, title, env.OPENAI_MODEL || 'gpt-4o-mini', structured)),
      signal: AbortSignal.timeout(timeout)
    });
    response = await send(true);
    try { body = await response.json(); }
    catch { throw new ProviderError('The provider returned an unreadable response.', 502, 'provider_error'); }
    const providerMessage = body?.error?.message || '';
    if (!response.ok && response.status === 400 && /json.schema|structured output|response_format.{0,30}(unsupported|not support)/i.test(providerMessage)) {
      // Some compatible APIs lack JSON Schema mode but still provide JSON mode.
      response = await send(false);
      try { body = await response.json(); }
      catch { throw new ProviderError('The provider returned an unreadable response.', 502, 'provider_error'); }
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new ProviderError('The model request timed out. Try again or increase REQUEST_TIMEOUT_MS.', 504, 'timeout');
    throw new ProviderError('Could not reach the model provider. Check the provider URL and network connection.', 502, 'network_error');
  }

  if (body === undefined) throw new ProviderError('The provider returned an unreadable response.', 502, 'provider_error');
  if (!response.ok) {
    if (response.status === 429) throw new ProviderError('The provider rate limit was reached. Wait a moment and retry.', 429, 'rate_limit');
    if (response.status === 401 || response.status === 403) throw new ProviderError('The provider rejected the API key or account permissions.', 502, 'authentication_error');
    throw new ProviderError(`The provider returned an error (HTTP ${response.status}).`, 502, 'provider_error');
  }
  if (body?.choices?.[0]?.finish_reason === 'length') throw new ProviderError('The model response was cut off. Try shorter notes.', 502, 'incomplete_response');
  const content = extractResponseText(body);
  const result = parseAndValidate(content, notes);
  if (!result.ok) throw new ProviderError(`The model response failed local validation: ${result.errors.join(' ')}`, 502, 'validation_error');
  return JSON.parse(content);
}
