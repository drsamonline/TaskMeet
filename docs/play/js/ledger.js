/*
 * TaskMeet — the team ledger.
 *
 * A decision log is worth sharing; a vault is not. This builds a read-only extract of
 * the decisions — number, title, status, date, owner, the recorded reason, what it
 * supersedes — seals it with a checksum so an edit is visible, and nothing else: no
 * notes, no tasks, no attachments, no reminders, no passphrases. Whoever receives the
 * file can read it, filter it, and choose to add it to their own ledger.
 *
 * Public surface: window.TaskMeetLedger
 *   .build(state, meta)          -> a ledger object
 *   .serialize(ledger)           -> sealed JSON string
 *   .parse(text)                 -> { ledger, state: 'ok'|'corrupt'|'empty' }
 *   .summarize(ledger)           -> { total, accepted, proposed, superseded, people[] }
 *   .rows(ledger, { query, status }) -> filtered rows for display
 *   .VERSION
 */
(() => {
  'use strict';

  const VERSION = 1;
  const FORMAT = 'taskmeet-ledger';

  function checksum(text) {
    if (window.TaskMeetVault?.checksum) return window.TaskMeetVault.checksum(text);
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  }

  // Only these fields cross the boundary. Anything added to a decision later has to be
  // added here deliberately, which is the point.
  function rowOf(decision) {
    if (!Array.isArray(decision)) return null;
    const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
    return {
      id: String(decision[0] || ''),
      title: String(decision[1] || ''),
      status: String(decision[2] || ''),
      date: String(decision[3] || ''),
      owner: String(decision[4] || ''),
      rationale: String(decision[5] || ''),
      supersedes: String(meta.supersedes || ''),
      reviewDue: String(meta.reviewDue || ''),
      confidence: String(meta.confidence || '')
    };
  }

  function build(state, meta = {}) {
    const decisions = (state?.decisions || []).map(rowOf).filter(Boolean);
    return {
      format: FORMAT,
      version: VERSION,
      exportedBy: String(meta.exportedBy || ''),
      exportedAt: new Date().toISOString(),
      app: String(meta.app || ''),
      decisions
    };
  }

  function serialize(ledger) {
    const body = JSON.stringify(ledger);
    return JSON.stringify({ body, checksum: checksum(body) });
  }

  function parse(text) {
    if (typeof text !== 'string' || !text.trim()) return { ledger: null, state: 'empty' };
    try {
      const outer = JSON.parse(text);
      // A sealed ledger is {body, checksum}; accept a bare one too, so a hand-written
      // or older file still opens.
      let ledger = outer;
      if (typeof outer?.body === 'string' && typeof outer.checksum === 'string') {
        if (checksum(outer.body) !== outer.checksum) return { ledger: null, state: 'corrupt' };
        ledger = JSON.parse(outer.body);
      }
      if (!ledger || ledger.format !== FORMAT) return { ledger: null, state: 'corrupt' };
      if (!Array.isArray(ledger.decisions)) return { ledger: null, state: 'corrupt' };
      return { ledger, state: 'ok' };
    } catch (_) {
      return { ledger: null, state: 'corrupt' };
    }
  }

  function summarize(ledger) {
    const rows = Array.isArray(ledger?.decisions) ? ledger.decisions : [];
    const count = status => rows.filter(row => String(row.status).toLowerCase() === status).length;
    const people = [...new Set(rows.map(row => String(row.owner || '').trim()).filter(Boolean))].sort();
    return {
      total: rows.length,
      accepted: count('accepted'),
      proposed: count('proposed'),
      superseded: rows.filter(row => rows.some(other => other.supersedes && other.supersedes === row.id)).length,
      people
    };
  }

  function rows(ledger, options = {}) {
    const query = String(options.query || '').trim().toLowerCase();
    const status = String(options.status || 'all').toLowerCase();
    const all = Array.isArray(ledger?.decisions) ? ledger.decisions : [];
    return all.filter(row => {
      if (status !== 'all' && String(row.status).toLowerCase() !== status) return false;
      if (!query) return true;
      return [row.id, row.title, row.rationale, row.owner, row.date]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }

  window.TaskMeetLedger = { build, serialize, parse, summarize, rows, rowOf, VERSION, format: FORMAT };
})();
