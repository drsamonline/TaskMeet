/*
 * TaskMeet calendar export — RFC 5545 (.ics).
 *
 * Reminders live only inside this browser, and a decision's review date was a
 * field nobody could act on outside the app. This turns both into a calendar
 * file any calendar app can subscribe to or import: Google Calendar, Apple
 * Calendar, Outlook, Thunderbird. Generated locally; nothing is uploaded.
 *
 * Public surface: window.TaskMeetICS
 *   .fromState(state) -> { text, eventCount, filename }
 */
(() => {
  'use strict';

  const CRLF = '\r\n';

  function escapeText(value) {
    return String(value == null ? '' : value)
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  // RFC 5545 §3.1: lines longer than 75 octets are folded with CRLF + space.
  function fold(line) {
    const bytes = new TextEncoder().encode(line);
    if (bytes.length <= 75) return line;
    const out = [];
    let current = '';
    let size = 0;
    for (const char of line) {
      const width = new TextEncoder().encode(char).length;
      if (size + width > 74) {
        out.push(current);
        current = ` ${char}`;
        size = 1 + width;
      } else {
        current += char;
        size += width;
      }
    }
    out.push(current);
    return out.join(CRLF);
  }

  function stamp(date) {
    const pad = number => String(number).padStart(2, '0');
    return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  }

  function dayStamp(date) {
    const pad = number => String(number).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  }

  function validDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function eventsFrom(state) {
    const events = [];
    (state.reminders || []).forEach(reminder => {
      if (reminder.done) return;
      const due = validDate(reminder.due);
      if (!due) return;
      events.push({
        uid: `reminder-${reminder.id}@taskmeet`,
        start: due,
        allDay: false,
        summary: reminder.text || 'Reminder',
        description: 'TaskMeet reminder. Set on this device; this calendar entry is a copy.',
        alarm: true
      });
    });
    (state.decisions || []).forEach(decision => {
      if (!Array.isArray(decision)) return;
      const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
      const review = validDate(meta.reviewDue);
      if (!review) return;
      events.push({
        uid: `decision-${decision[0]}@taskmeet`,
        start: review,
        allDay: true,
        summary: `Review: ${decision[1] || decision[0]}`,
        description: `${decision[0]} · ${decision[2] || 'Decision'}${decision[5] ? `\n${decision[5]}` : ''}`,
        alarm: false
      });
    });
    (state.tasks || []).forEach(task => {
      const due = validDate(task.due || task.dueAt);
      if (!due || task.done) return;
      events.push({
        uid: `task-${task.id}@taskmeet`,
        start: due,
        allDay: true,
        summary: task.text || 'Follow-up',
        description: [task.context, task.owner ? `Owner: ${task.owner}` : ''].filter(Boolean).join(' · '),
        alarm: false
      });
    });
    return events.sort((a, b) => a.start - b.start);
  }

  function localZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (_) {
      return 'UTC';
    }
  }

  function build(state) {
    const events = eventsFrom(state);
    const now = new Date();
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//TaskMeet//Local vault//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${escapeText('TaskMeet')}`,
      // Timed reminders are written in UTC (the trailing Z), which every client
      // reads correctly. All-day entries are a calendar date in the zone named
      // here, so a review date does not shift by a day when it is imported.
      `X-WR-TIMEZONE:${escapeText(localZone())}`
    ];
    events.forEach(event => {
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${event.uid}`);
      lines.push(`DTSTAMP:${stamp(now)}`);
      if (event.allDay) {
        const end = new Date(event.start.getTime() + 24 * 60 * 60 * 1000);
        lines.push(`DTSTART;VALUE=DATE:${dayStamp(event.start)}`);
        lines.push(`DTEND;VALUE=DATE:${dayStamp(end)}`);
        lines.push('TRANSP:TRANSPARENT');
      } else {
        const end = new Date(event.start.getTime() + 30 * 60 * 1000);
        lines.push(`DTSTART:${stamp(event.start)}`);
        lines.push(`DTEND:${stamp(end)}`);
      }
      lines.push(`SUMMARY:${escapeText(event.summary)}`);
      if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
      lines.push('CATEGORIES:TaskMeet');
      if (event.alarm) {
        lines.push('BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(event.summary)}`, 'END:VALARM');
      }
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const text = `${lines.map(fold).join(CRLF)}${CRLF}`;
    const today = new Date();
    const filename = `taskmeet-${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}.ics`;
    return { text, eventCount: events.length, filename };
  }

  // Reading a calendar back in. Exported reminders were one-way; this closes the
  // loop so an .ics from any calendar can become reminders here.
  function unfold(text) {
    return String(text || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  }

  function unescapeText(value) {
    return String(value == null ? '' : value)
      .replace(/\\n/gi, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\');
  }

  function parse(text) {
    const lines = unfold(text);
    const events = [];
    let current = null;
    lines.forEach(line => {
      if (/^BEGIN:VEVENT$/i.test(line)) { current = {}; return; }
      if (/^END:VEVENT$/i.test(line)) {
        if (current) events.push(current);
        current = null;
        return;
      }
      if (!current) return;
      const match = line.match(/^([A-Za-z-]+)(;[^:]*)?:(.*)$/);
      if (!match) return;
      const key = match[1].toUpperCase();
      const value = match[3];
      if (key === 'UID') current.uid = value.trim();
      else if (key === 'SUMMARY') current.summary = unescapeText(value).trim();
      else if (key === 'DESCRIPTION') current.description = unescapeText(value).trim();
      else if (key === 'DTSTART') current.start = parseDate(value);
      else if (key === 'DTEND') current.end = parseDate(value);
    });
    return events.filter(event => event.summary || event.start);
  }

  function parseDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return null;
    // 20261205T093000Z, 20261205T093000, or 20261205 (all-day)
    const match = raw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
    if (!match) return null;
    const [, year, month, day, hour, minute, second, utc] = match;
    const date = utc
      ? new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour || 0), Number(minute || 0), Number(second || 0)))
      : new Date(Number(year), Number(month) - 1, Number(day), Number(hour || 0), Number(minute || 0), Number(second || 0));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  window.TaskMeetICS = { build, eventsFrom, escapeText, fold, parse, parseDate, unfold, localZone };
})();
