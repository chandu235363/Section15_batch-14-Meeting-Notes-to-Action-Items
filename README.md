# Project 29: Meeting Notes to Action Items

A small course project that turns meeting notes into reviewable action items. It uses a server-side OpenAI-compatible chat completions API request with JSON Schema output, then validates the response locally before the browser displays anything.

Each item has `task`, `owner`, `due_date`, `source_quote`, `status`, and `kind`. `owner` and `due_date` are `null` unless present in the supporting sentence. `kind` separates an explicit `commitment` from a `suggestion`; general discussion is omitted. New items have status `open`.

## Requirements

- Node.js 18 or newer (no package installation or external libraries required)
- An API key from an OpenAI-compatible provider to run live extraction

## Setup and run

```powershell
Copy-Item .env.example .env
```

Set `OPENAI_API_KEY` in your shell or in `.env` (the project deliberately does not include a `.env` loader, so shell variables are simplest):

```powershell
$env:OPENAI_API_KEY="your-api-key"
node server.mjs
```

Open <http://localhost:3000>. To change the port or model:

```powershell
$env:OPENAI_BASE_URL="https://api.openai.com/v1"
$env:OPENAI_MODEL="gpt-4o-mini"
$env:PORT="3000"
$env:REQUEST_TIMEOUT_MS="20000"
node server.mjs
```

`OPENAI_BASE_URL` should be the API base path, without `/chat/completions`. Keep the API key on the server and do not commit it. `.gitignore` excludes `.env` files. Meeting notes are sent to the configured model provider for processing. This app does not store notes or results.

## Demo script

1. Start the app and open the local URL.
2. Select **Clear assignments**, extract, and inspect how the exact quote supports the owner and deadline.
3. Select **Missing owner and date**. The UI should display the missing fields as “not stated” and label the unassigned proposal as a suggestion.
4. Select **Ambiguous and non-action discussion**. Discussion without a concrete next step should result in no cards.
5. Paste a sentence like “We should ask someone to look into this” and inspect whether it is classified as a suggestion, with null owner/date.
6. Check off an item and copy the list to show the reviewer workflow.

## Architecture

- `index.html`, `styles.css`, `app.js`: responsive single-page interface, sample selector, result cards, source quotes, completion checkboxes and copy action.
- `server.mjs`: built-in Node HTTP server and `/api/extract` endpoint; validates requests and serves local files.
- `lib/extractor.mjs`: JSON Schema, prompt construction, JSON parsing, and local evidence/schema checks.
- `lib/provider.mjs`: OpenAI-compatible provider call, timeout handling, and typed errors. The API key is only sent from this server to the configured provider.
- `data/samples.json`: three demo transcripts with expected structured items.
- `tests/extractor.test.mjs`: built-in Node tests, using mocked provider responses.
- `scripts/evaluate.mjs`: live evaluation run against the labeled samples.

## Tests

No API key is needed for the unit tests:

```powershell
npm test
```

The tests cover schema shape, valid null values, suggestions, malformed JSON, invalid structure, unsupported/invented details, empty input, non-action discussion, provider timeouts and rate limits. Provider calls are mocked.

## Evaluation

With `OPENAI_API_KEY` configured, run:

```powershell
npm run evaluate
```

This calls the configured model once for each included transcript. Exact item precision is the number of predicted items whose normalized task, owner, due date, exact source quote, and kind all match a labeled item divided by all predicted items. Exact item recall is those exact matches divided by all expected items. The script also reports field accuracy for items paired by normalized task. Since the sample set is small, results are illustrative rather than a reliable model benchmark. Calls may incur provider charges.

## Design decisions and limitations

- Schema-constrained generation reduces format drift; local validation remains necessary and rejects unsupported quote, owner, date, or task details.
- The source quote must be an exact substring of the notes. Owner and due date must appear in that quote. Every meaningful task word must also appear in its quote. This conservative check can reject safe paraphrases and is not a full entailment model; review the quote before acting.
- `commitment` versus `suggestion` depends on the model's interpretation of natural language. The UI labels suggestions so they are not mistaken for assignments. There are no guarantees against every misclassification.
- Relative dates such as “next Friday” stay in the wording from the notes; the app does not resolve them to calendar dates.
- The API is OpenAI-compatible Chat Completions with JSON Schema response format. If a provider explicitly rejects JSON Schema mode, the app retries once in JSON mode and still applies local validation. JSON mode does not enforce schema adherence at generation time, so malformed or unsupported output is rejected before display.
- This is a local learning demo. It does not include authentication, persistence, team sharing, or production deployment protections.
