const notesEl = document.querySelector('#notes');
const titleEl = document.querySelector('#meeting-title');
const sampleSelect = document.querySelector('#sample-select');
const extractButton = document.querySelector('#extract');
const errorEl = document.querySelector('#error-message');
const listEl = document.querySelector('#task-list');
const emptyEl = document.querySelector('#empty-state');
const loadingEl = document.querySelector('#loading-state');
const footerEl = document.querySelector('#results-footer');
const copyButton = document.querySelector('#copy-button');
let tasks = [];

function updateCount() {
  const words = notesEl.value.trim().match(/\S+/g)?.length ?? 0;
  document.querySelector('#word-count').textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
}

function setBusy(busy) {
  extractButton.disabled = busy;
  extractButton.innerHTML = busy ? '<span class="button-sparkle">✳</span> Working…' : '<span class="button-sparkle">✳</span> Extract action items <span class="button-arrow">↗</span>';
  loadingEl.hidden = !busy;
  emptyEl.hidden = busy || tasks.length > 0;
  listEl.hidden = busy || tasks.length === 0;
}

function chip(label, kind = '') {
  const item = document.createElement('span');
  item.className = `meta-chip ${kind}`;
  item.textContent = label;
  return item;
}

function renderTasks() {
  listEl.replaceChildren();
  tasks.forEach((task, index) => {
    const card = document.createElement('article');
    card.className = `task-card${task.done ? ' is-done' : ''}${task.kind === 'suggestion' ? ' is-suggestion' : ''}`;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox'; checkbox.className = 'task-check'; checkbox.checked = Boolean(task.done);
    checkbox.setAttribute('aria-label', `Mark task ${index + 1} complete`);
    checkbox.addEventListener('change', () => { task.done = checkbox.checked; card.classList.toggle('is-done', checkbox.checked); updateProgress(); });

    const content = document.createElement('div'); content.className = 'task-copy';
    const header = document.createElement('div'); header.className = 'task-top';
    const description = document.createElement('div'); description.className = 'task-description'; description.textContent = task.task;
    const type = chip(task.kind === 'suggestion' ? 'SUGGESTION' : 'COMMITMENT', task.kind === 'suggestion' ? 'suggestion-chip' : 'commitment-chip');
    header.append(description, type); content.append(header);
    const meta = document.createElement('div'); meta.className = 'task-meta';
    meta.append(chip(task.owner || 'Owner not stated', task.owner ? 'owner' : 'muted-chip'));
    meta.append(chip(task.due_date || 'Date not stated', task.due_date ? 'due' : 'muted-chip'));
    content.append(meta);
    const quote = document.createElement('blockquote'); quote.className = 'source-quote';
    const quoteLabel = document.createElement('span'); quoteLabel.textContent = 'SOURCE';
    const quoteText = document.createElement('p'); quoteText.textContent = `“${task.source_quote}”`;
    quote.append(quoteLabel, quoteText); content.append(quote);
    card.append(checkbox, content); listEl.append(card);
  });
  listEl.hidden = tasks.length === 0; emptyEl.hidden = tasks.length > 0; footerEl.hidden = tasks.length === 0;
  copyButton.disabled = tasks.length === 0;
  document.querySelector('#result-count').textContent = tasks.length;
  document.querySelector('#nav-count').textContent = tasks.length;
  updateProgress();
}

function updateProgress() {
  const done = tasks.filter((task) => task.done).length;
  document.querySelector('#completion-label').textContent = `${done} of ${tasks.length} done`;
}

async function loadSamples() {
  try {
    const response = await fetch('/data/samples.json');
    if (!response.ok) throw new Error('Could not load samples');
    const samples = await response.json();
    samples.forEach((sample) => {
      const option = document.createElement('option'); option.value = sample.id; option.textContent = sample.label;
      sampleSelect.append(option);
    });
    sampleSelect.addEventListener('change', () => {
      const sample = samples.find((item) => item.id === sampleSelect.value);
      if (!sample) return;
      notesEl.value = sample.notes; titleEl.value = sample.label; tasks = []; renderTasks(); errorEl.hidden = true; updateCount();
    });
  } catch { errorEl.textContent = 'Sample transcripts could not be loaded.'; errorEl.hidden = false; }
}

async function extractTasks() {
  const notes = notesEl.value.trim();
  if (!notes) { errorEl.textContent = 'Add meeting notes first, then try again.'; errorEl.hidden = false; notesEl.focus(); return; }
  errorEl.hidden = true; setBusy(true);
  try {
    const response = await fetch('/api/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes, title: titleEl.value.trim() }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not extract action items.');
    tasks = (data.items || []).map((task) => ({ ...task, done: false }));
    renderTasks();
    if (!tasks.length) { errorEl.textContent = 'No commitments or clear suggestions found. Discussion alone is not an action item.'; errorEl.hidden = false; }
  } catch (error) {
    errorEl.textContent = error.message || 'Something went wrong. Check the server and try again.'; errorEl.hidden = false;
  } finally { setBusy(false); }
}

notesEl.addEventListener('input', updateCount);
extractButton.addEventListener('click', extractTasks);
document.querySelector('#clear-notes').addEventListener('click', () => { notesEl.value = ''; titleEl.value = ''; sampleSelect.value = ''; tasks = []; renderTasks(); errorEl.hidden = true; updateCount(); notesEl.focus(); });
copyButton.addEventListener('click', async () => {
  const text = tasks.map((task) => `- [${task.done ? 'x' : ' '}] [${task.kind}] ${task.task} — ${task.owner || 'Owner not stated'} · Due ${task.due_date || 'date not stated'}\n  Source: “${task.source_quote}”`).join('\n');
  try { await navigator.clipboard.writeText(text); copyButton.innerHTML = '<span>✓</span> Copied'; setTimeout(() => { copyButton.innerHTML = '<span>▣</span> Copy list'; }, 1400); }
  catch { errorEl.textContent = 'Clipboard access is unavailable in this browser.'; errorEl.hidden = false; }
});
updateCount();
loadSamples();
