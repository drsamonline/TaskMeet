/*
 * TaskMeet — text inside attachments.
 *
 * An attachment could be found by its filename and nothing else: a decision with a
 * supplier contract in it answered "invoice" only if you had named the file well.
 * This pulls the text out of the formats that need no parser — plain text, Markdown,
 * CSV, JSON, .ics — at capture time, caps it, and hands it to the search index.
 *
 * What is deliberately not here: PDF, DOCX, XLSX, PPTX. Reading those means shipping
 * a parser, and this repository loads nothing it did not write. Those attachments are
 * still searchable by name, and the app says so rather than pretending.
 *
 * Public surface: window.TaskMeetExtract
 *   .TEXTUAL(extension or mime) -> boolean
 *   .clean(text) -> normalised, capped text
 *   .MAX_CHARS
 */
(() => {
  'use strict';

  const MAX_CHARS = 20000;

  const EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'ics', 'log', 'yaml', 'yml', 'ini', 'conf'];
  const MIMES = ['text/', 'application/json', 'text/calendar', 'application/x-ndjson'];

  function extensionOf(name) {
    const match = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return match ? match[1] : '';
  }

  function TEXTUAL(nameOrMime) {
    const value = String(nameOrMime || '').toLowerCase();
    if (!value) return false;
    if (EXTENSIONS.includes(extensionOf(value))) return true;
    return MIMES.some(prefix => value.startsWith(prefix));
  }

  // Collapse whitespace, drop control characters, and cut at the cap so one large log
  // cannot dominate the index or the vault.
  function clean(text) {
    const flat = String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
      .trim();
    return flat.length > MAX_CHARS ? `${flat.slice(0, MAX_CHARS)}…` : flat;
  }

  window.TaskMeetExtract = { TEXTUAL, clean, MAX_CHARS, extensions: EXTENSIONS.slice() };
})();
