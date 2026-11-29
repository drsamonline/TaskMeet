/*
 * TaskMeet — small pure helpers.
 *
 * These lived inside app.js where no test could reach them: the byte formatter,
 * the CSV quoting, the quota-error test, the decision-id allocation and the vault
 * summary used by the restore diff. They are the parts with rules worth checking,
 * so they live here now and app.js calls them.
 *
 * Public surface: window.TaskMeetFormat
 *   .bytes(n)                  -> "12 KB"
 *   .csvCell(value)            -> RFC 4180 quoted field
 *   .csv(rows)                 -> CRLF document
 *   .isQuotaError(error)       -> boolean
 *   .nextId(lists)             -> "DR-0005"
 *   .summarise(vault)          -> { decisions, notes, tasks, reminders, attachments }
 */
(() => {
  'use strict';

  function bytes(value) {
    const n = Number(value) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function csvCell(value) {
    return `"${String(value == null ? '' : value).replace(/"/g, '""')}"`;
  }

  function csv(rows) {
    return `${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
  }

  function isQuotaError(error) {
    if (!error) return false;
    return error.name === 'QuotaExceededError' ||
      error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      error.code === 22 ||
      error.code === 1014;
  }

  // Every list is scanned, so a decision minted in another tab cannot be reissued
  // here: the caller passes both its own decisions and the freshest from storage.
  function nextId(lists) {
    let largest = 0;
    (lists || []).forEach(list => {
      if (!Array.isArray(list)) return;
      list.forEach(decision => {
        const match = String(decision && decision[0] != null ? decision[0] : '').match(/DR-(\d+)/);
        if (match) largest = Math.max(largest, Number(match[1]));
      });
    });
    return `DR-${String(largest + 1).padStart(4, '0')}`;
  }

  function summarise(vault) {
    const source = vault && typeof vault === 'object' ? vault : {};
    const list = key => (Array.isArray(source[key]) ? source[key] : []);
    return {
      decisions: list('decisions').length,
      notes: list('inbox').length,
      tasks: list('tasks').length,
      reminders: list('reminders').length,
      attachments: list('storyMedia').length
    };
  }

  window.TaskMeetFormat = { bytes, csvCell, csv, isQuotaError, nextId, summarise };
})();
