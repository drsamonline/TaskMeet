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

  // ---- Office Open XML -------------------------------------------------------
  // A .docx, .xlsx or .pptx is a ZIP of XML, and the app already ships JSZip for its
  // backup archive. Reading the words out of one needs no new dependency: unzip the
  // part that holds them and strip the tags.
  const OFFICE = { docx: 'word/document.xml', xlsx: 'xl/sharedStrings.xml', pptx: null };

  function OFFICE_FORMAT(name) {
    const extension = extensionOf(name);
    return Object.prototype.hasOwnProperty.call(OFFICE, extension) ? extension : '';
  }

  function xmlToText(xml) {
    return String(xml || '')
      .replace(/<w:p[ >]/g, '\n<w:p ')
      .replace(/<a:p>/g, '\n<a:p>')
      .replace(/<\/si>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  }

  async function fromOffice(buffer, name) {
    const format = OFFICE_FORMAT(name);
    if (!format || !window.JSZip) return '';
    try {
      const zip = await window.JSZip.loadAsync(buffer);
      if (format === 'pptx') {
        const slides = Object.keys(zip.files)
          .filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))
          .sort((a, b) => Number(a.match(/(\d+)/)[1]) - Number(b.match(/(\d+)/)[1]));
        const parts = [];
        for (const path of slides) parts.push(xmlToText(await zip.file(path).async('string')));
        return clean(parts.join('\n'));
      }
      const part = zip.file(OFFICE[format]);
      if (!part) return '';
      return clean(xmlToText(await part.async('string')));
    } catch (_) {
      return '';
    }
  }

  // ---- PDF, best effort ------------------------------------------------------
  // A PDF's text sits in content streams that are usually Flate-compressed, and the
  // browser can inflate those natively (DecompressionStream), so the simple case needs
  // no library. What this cannot do: map glyph ids back through a font's encoding, or
  // read a scanned page. Those produce nothing, and the app says so rather than
  // pretending the file was indexed.
  function PDF(name) {
    return extensionOf(name) === 'pdf';
  }

  async function inflate(bytes) {
    if (typeof DecompressionStream !== 'function') return '';
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
      return await new Response(stream).text();
    } catch (_) {
      return '';
    }
  }

  function textFromContentStream(content) {
    const pieces = [];
    const pattern = /\(((?:\\.|[^\\()])*)\)\s*Tj|\[((?:[^\[\]]|\\.)*)\]\s*TJ/g;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      if (match[1] !== undefined) {
        pieces.push(match[1]);
      } else {
        const literal = /\(((?:\\.|[^\\()])*)\)/g;
        let part;
        while ((part = literal.exec(match[2])) !== null) pieces.push(part[1]);
        pieces.push(' ');
      }
    }
    return pieces.join('').replace(/\\([nrtbf])/g, ' ').replace(/\\(.)/g, '$1');
  }

  async function fromPdf(buffer) {
    const bytes = new Uint8Array(buffer);
    let raw = '';
    for (let index = 0; index < bytes.length; index += 1) raw += String.fromCharCode(bytes[index]);
    const chunks = [];
    const streamPattern = /stream\r?\n([\s\S]*?)endstream/g;
    let match;
    while ((match = streamPattern.exec(raw)) !== null) {
      const body = match[1];
      if (/\bBT\b[\s\S]*\bET\b/.test(body)) {
        chunks.push(textFromContentStream(body));
        continue;
      }
      const start = match.index + match[0].indexOf('stream') + 'stream'.length;
      const offset = start + (raw[start] === '\r' ? 2 : 1);
      const inflated = await inflate(bytes.subarray(offset, offset + body.length));
      if (/\bBT\b[\s\S]*\bET\b/.test(inflated)) chunks.push(textFromContentStream(inflated));
    }
    return clean(chunks.join('\n'));
  }

  async function fromBuffer(buffer, name) {
    if (OFFICE_FORMAT(name)) return fromOffice(buffer, name);
    if (PDF(name)) return fromPdf(buffer);
    return '';
  }

  window.TaskMeetExtract = {
    TEXTUAL, clean, MAX_CHARS, extensions: EXTENSIONS.slice(),
    OFFICE_FORMAT, PDF, fromBuffer, fromOffice, fromPdf, xmlToText, textFromContentStream
  };
})();
