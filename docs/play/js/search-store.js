/*
 * TaskMeet — search index persistence.
 *
 * Measured before it was built: building the index takes ~100 ms at 300 records,
 * ~310 ms at 1,500 and ~1.3 s at 6,000 (headless Chromium, this repository's own
 * fixture generator). A rebuild on every cold start is fine for a demo vault and
 * not fine for a year of meetings.
 *
 * So the index is serialised to IndexedDB, keyed by a fingerprint of the vault.
 * The fingerprint is built from ids and text lengths only — no tokenising — so
 * checking it is cheap enough to do on every load. A mismatch means the vault
 * changed and the index is rebuilt from scratch.
 *
 * The serialise/deserialise half is pure and covered by tests; the IndexedDB
 * half is thin glue and is not (no IndexedDB in Node).
 *
 * Public surface: window.TaskMeetSearchStore
 *   .fingerprint(state)              -> string
 *   .serialize(index, state)         -> { version, fingerprint, docs, postings }
 *   .deserialize(stored)             -> Index | null
 *   .load() / .save(payload) / .clear()   (async, IndexedDB)
 */
(() => {
  'use strict';

  const VERSION = 1;
  const DB_NAME = 'taskmeet-search';
  const STORE = 'index';
  const KEY = 'current';

  function hash(text) {
    // FNV-1a, 32-bit. Small, fast, and stable across engines.
    let value = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      value ^= text.charCodeAt(index);
      value = Math.imul(value, 0x01000193);
    }
    return (value >>> 0).toString(16);
  }

  function signature(state) {
    const parts = [];
    const push = (kind, index, title, body, meta) => {
      parts.push(`${kind}${index}:${String(title || '').length}:${String(body || '').length}:${String(meta || '').length}`);
    };
    (state.decisions || []).forEach((decision, index) => {
      if (!Array.isArray(decision)) return;
      const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
      push('d', index, decision[1], decision[5], [decision[0], decision[2], decision[3], meta.health, meta.alternatives].join(''));
    });
    (state.inbox || []).forEach((note, index) => push('n', index, note.text, note.text, note.type));
    (state.tasks || []).forEach((task, index) => push('t', index, task.text, task.notes, [task.context, task.owner, task.done].join('')));
    (state.reminders || []).forEach((reminder, index) => push('r', index, reminder.text, '', [reminder.done, reminder.due].join('')));
    return `${parts.length}|${parts.join(',')}`;
  }

  function fingerprint(state) {
    return `${VERSION}-${hash(signature(state))}`;
  }

  function serialize(index, state) {
    const docs = index.docs.map(doc => ({
      type: doc.type,
      index: doc.index,
      title: doc.title,
      body: doc.body,
      fields: doc.fields,
      date: doc.date
    }));
    const postings = [];
    index.postings.forEach((entry, term) => {
      const list = [];
      entry.forEach((counts, docIndex) => list.push([docIndex, [counts.title, counts.body, counts.meta]]));
      postings.push([term, list]);
    });
    return { version: VERSION, fingerprint: fingerprint(state), docs, postings };
  }

  function deserialize(stored) {
    if (!stored || stored.version !== VERSION) return null;
    if (!Array.isArray(stored.docs) || !Array.isArray(stored.postings)) return null;
    if (!window.TaskMeetSearch || !window.TaskMeetSearch.Index) return null;
    const postings = new Map();
    stored.postings.forEach(entry => {
      if (!Array.isArray(entry) || entry.length !== 2) return;
      const [term, list] = entry;
      const inner = new Map();
      (list || []).forEach(pair => {
        if (!Array.isArray(pair) || pair.length !== 2) return;
        const [docIndex, counts] = pair;
        inner.set(Number(docIndex), { title: Number(counts[0]) || 0, body: Number(counts[1]) || 0, meta: Number(counts[2]) || 0 });
      });
      if (inner.size) postings.set(String(term), inner);
    });
    if (!postings.size) return null;
    return window.TaskMeetSearch.Index.fromPostings({ docs: stored.docs, postings });
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB is unavailable'));
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open the index store'));
    });
  }

  async function withStore(mode, operation) {
    const db = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const store = transaction.objectStore(STORE);
        let result;
        try {
          result = operation(store);
        } catch (error) {
          reject(error);
          return;
        }
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => reject(transaction.error || new Error('Index store failed'));
        transaction.onabort = () => reject(transaction.error || new Error('Index store aborted'));
      });
    } finally {
      db.close();
    }
  }

  function load() {
    return withStore('readonly', store => {
      let value = null;
      const request = store.get(KEY);
      request.onsuccess = () => { value = request.result || null; };
      return { get value() { return value; } };
    }).then(box => (box && box.value) || null);
  }

  function save(payload) {
    return withStore('readwrite', store => store.put(payload, KEY)).then(() => true);
  }

  function clear() {
    return withStore('readwrite', store => store.delete(KEY)).then(() => true);
  }

  window.TaskMeetSearchStore = { fingerprint, serialize, deserialize, load, save, clear, VERSION };
})();
