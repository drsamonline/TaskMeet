/*
 * TaskMeet — Markdown export.
 *
 * The app stores everything in localStorage, which is not a file you can read,
 * grep, diff or commit. This turns the vault into plain Markdown: one file per
 * decision, one per note, plus a tasks index and a reminders index. Front matter
 * carries the structured fields so a script can read them back; the body is the
 * prose a person wrote.
 *
 * Pure functions, no DOM: loaded by the app and by tests/test.mjs alike.
 *
 * Public surface: window.TaskMeetMarkdown
 *   .build(state)                                  -> { files: [{path, text}], count }
 *   .thread(decision, tasks, note)                 -> string
 *   .slugify(text)                                 -> string
 */
(() => {
  'use strict';

  const ROOT = 'taskmeet-export';

  function slugify(value, fallback = 'untitled') {
    const slug = String(value || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/g, '');
    return slug || fallback;
  }

  // JSON.stringify produces a valid YAML double-quoted scalar, which is the
  // safest thing to put in front matter when the value may contain ":" or "#".
  const scalar = value => JSON.stringify(value == null ? '' : String(value));

  function frontMatter(pairs) {
    const lines = ['---'];
    Object.entries(pairs).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') return;
      if (Array.isArray(value)) {
        if (!value.length) return;
        lines.push(`${key}:`);
        value.forEach(item => lines.push(`  - ${scalar(item)}`));
        return;
      }
      if (typeof value === 'boolean' || typeof value === 'number') {
        lines.push(`${key}: ${value}`);
        return;
      }
      lines.push(`${key}: ${scalar(value)}`);
    });
    lines.push('---', '');
    return lines.join('\n');
  }

  function isoDay(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
  }

  function uniquePath(taken, path) {
    if (!taken.has(path)) {
      taken.add(path);
      return path;
    }
    const match = path.match(/^(.*?)(\.md)?$/);
    let counter = 2;
    let candidate = `${match[1]}-${counter}.md`;
    while (taken.has(candidate)) {
      counter += 1;
      candidate = `${match[1]}-${counter}.md`;
    }
    taken.add(candidate);
    return candidate;
  }

  function attachmentsOf(state, ownerType, ownerId) {
    return (state.storyMedia || []).filter(item => item.ownerType === ownerType && String(item.ownerId) === String(ownerId));
  }

  function taskLines(tasks) {
    if (!tasks.length) return ['_None._'];
    return tasks.map(task => {
      const bits = [task.owner ? `owner: ${task.owner}` : '', task.context || '', task.waitingOn ? `waiting on ${task.waitingOn}` : '']
        .filter(Boolean)
        .join(' · ');
      return `- [${task.done ? 'x' : ' '}] ${task.text || 'Untitled task'}${bits ? ` — ${bits}` : ''}`;
    });
  }

  function decisionFile(state, decision, index) {
    const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
    const linkedTasks = (state.tasks || []).filter(task => task.decisionId === decision[0]);
    const sourceNote = meta.sourceNoteId ? (state.inbox || []).find(note => String(note.id) === String(meta.sourceNoteId)) : null;
    const evidence = attachmentsOf(state, 'decision', decision[0]);
    const body = [
      frontMatter({
        id: decision[0],
        title: decision[1],
        status: decision[2],
        recorded: decision[3],
        source: decision[4],
        confidence: meta.confidence || 'Confirmed',
        health: meta.health || 'On track',
        review_due: meta.reviewDue || '',
        supersedes: meta.supersedes || '',
        superseded_by: meta.supersededBy || '',
        exported: isoDay(new Date()),
        type: 'decision'
      }).trimEnd(),
      '',
      `# ${decision[1] || 'Untitled decision'}`,
      '',
      '## Decision',
      '',
      decision[5] || '_No detail recorded._',
      ''
    ];
    if (meta.alternatives) body.push('## Alternatives considered', '', meta.alternatives, '');
    if (meta.supersedes) body.push(`Replaces **${meta.supersedes}**.`, '');
    if (meta.supersededBy) body.push(`Replaced by **${meta.supersededBy}**.`, '');
    body.push('## Follow-through', '', ...taskLines(linkedTasks), '');
    if (sourceNote) {
      body.push('## Source note', '', `> ${String(sourceNote.text || '').replace(/\n+/g, '\n> ')}`, '');
      if (sourceNote.date) body.push(`Captured ${sourceNote.date}.`, '');
    }
    if (evidence.length) {
      body.push('## Evidence', '');
      evidence.forEach(item => body.push(`- ${item.name || 'Attachment'}${item.size ? ` (${Math.round(item.size / 1024)} KB)` : ''}`));
      body.push('', '_Attachments stay in the browser they were added in; this list records what existed._', '');
    }
    const path = `decisions/${slugify(`${decision[0]} ${decision[1] || ''}`)}.md`;
    return { path, text: body.join('\n').replace(/\n{3,}/g, '\n\n'), index };
  }

  function noteFile(state, note, index) {
    const files = attachmentsOf(state, 'note', note.id);
    const body = [
      frontMatter({
        type: note.type || 'Note',
        date: note.date || '',
        captured: isoDay(note.capturedAt || ''),
        exported: isoDay(new Date()),
        kind: 'note'
      }).trimEnd(),
      '',
      `# ${String(note.text || 'Untitled note').split('\n')[0].slice(0, 80)}`,
      '',
      String(note.text || ''),
      ''
    ];
    if (files.length) {
      body.push('## Attachments', '');
      files.forEach(item => body.push(`- ${item.name || 'Attachment'}`));
      body.push('');
    }
    const path = `notes/${slugify(`${note.date || isoDay(note.capturedAt) || 'note'} ${String(note.text || '').slice(0, 40)}`)}.md`;
    return { path, text: body.join('\n').replace(/\n{3,}/g, '\n\n'), index };
  }

  function build(state) {
    const taken = new Set();
    const files = [];
    const decisions = (state.decisions || []).filter(item => Array.isArray(item) && item.length >= 6);
    const notes = state.inbox || [];
    const tasks = state.tasks || [];
    const reminders = (state.reminders || []).filter(item => item && typeof item === 'object');

    decisions.forEach((decision, index) => {
      const file = decisionFile(state, decision, index);
      files.push({ path: uniquePath(taken, file.path), text: file.text });
    });
    notes.forEach((note, index) => {
      const file = noteFile(state, note, index);
      files.push({ path: uniquePath(taken, file.path), text: file.text });
    });

    const open = tasks.filter(task => !task.done);
    const done = tasks.filter(task => task.done);
    files.push({
      path: uniquePath(taken, 'tasks.md'),
      text: [
        frontMatter({ kind: 'tasks', exported: isoDay(new Date()), open: open.length, done: done.length }).trimEnd(),
        '',
        '# Follow-ups',
        '',
        '## Open',
        '',
        ...taskLines(open),
        '',
        '## Done',
        '',
        ...taskLines(done),
        ''
      ].join('\n').replace(/\n{3,}/g, '\n\n')
    });

    files.push({
      path: uniquePath(taken, 'reminders.md'),
      text: [
        frontMatter({ kind: 'reminders', exported: isoDay(new Date()) }).trimEnd(),
        '',
        '# Reminders',
        '',
        reminders.length
          ? reminders
              .slice()
              .sort((a, b) => String(a.due).localeCompare(String(b.due)))
              .map(reminder => `- [${reminder.done ? 'x' : ' '}] ${reminder.text || 'Reminder'}${reminder.due ? ` — ${isoDay(reminder.due)}` : ''}`)
              .join('\n')
          : '_None._',
        ''
      ].join('\n').replace(/\n{3,}/g, '\n\n')
    });

    files.push({
      path: uniquePath(taken, 'README.md'),
      text: [
        frontMatter({
          kind: 'index',
          exported: isoDay(new Date()),
          decisions: decisions.length,
          notes: notes.length,
          tasks: tasks.length,
          reminders: reminders.length
        }).trimEnd(),
        '',
        '# TaskMeet export',
        '',
        `Exported from TaskMeet on ${isoDay(new Date())}.`,
        '',
        '| Folder | Files |',
        '|---|---|',
        `| \`decisions/\` | ${decisions.length} |`,
        `| \`notes/\` | ${notes.length} |`,
        '| `tasks.md` | 1 |',
        '| `reminders.md` | 1 |',
        '',
        'Front matter carries the structured fields (id, status, dates, review date).',
        'The body is what was written. Nothing here was rewritten on export.',
        ''
      ].join('\n').replace(/\n{3,}/g, '\n\n')
    });

    return { files, count: files.length, root: ROOT };
  }

  // One decision with its follow-ups and evidence — the same shape as a ledger
  // entry, so a thread can be committed, mailed or pasted without the app.
  function thread(decision, linkedTasks = [], sourceNote = null) {
    const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
    const lines = [
      frontMatter({
        id: decision[0],
        status: decision[2],
        recorded: decision[3],
        source: decision[4],
        confidence: meta.confidence || 'Confirmed',
        review_due: meta.reviewDue || '',
        kind: 'decision-thread'
      }).trimEnd(),
      '',
      `# ${decision[1] || decision[0]}`,
      '',
      decision[5] || '',
      ''
    ];
    if (meta.alternatives) lines.push('## Alternatives considered', '', meta.alternatives, '');
    lines.push('## Follow-through', '', ...taskLines(linkedTasks), '');
    if (sourceNote) lines.push('## Source note', '', `> ${String(sourceNote.text || '').replace(/\n+/g, '\n> ')}`, '');
    return lines.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  window.TaskMeetMarkdown = { build, thread, slugify, ROOT };
})();
