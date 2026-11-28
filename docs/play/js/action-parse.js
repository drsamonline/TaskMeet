/*
 * TaskMeet — action-line parsing.
 *
 * The lens finds the sentence that assigned work; it never said who owns it or
 * when it is due, so every extracted follow-up arrived as a bare sentence and the
 * owner and date had to be retyped. This reads them off the sentence.
 *
 * Deliberately conservative: a wrong owner is worse than no owner, so a name is
 * only taken when the sentence says so ("owner:", "assigned to", "@name") or when
 * a capitalised word is the subject of "will". A due date is only taken when the
 * sentence names one; the default time is 17:00 local on that day.
 *
 * Pure functions, no DOM: loaded by the app and by tests/test.mjs alike.
 *
 * Public surface: window.TaskMeetActionParse
 *   .parse(text, now) -> { text, owner, due, dueLabel }
 */
(() => {
  'use strict';

  const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const DEFAULT_HOUR = 17;

  function nameFrom(value) {
    const cleaned = String(value || '').trim().replace(/[.,;:]+$/, '');
    if (!cleaned) return '';
    // Two words at most, each capitalised: "Maya" or "Maya Rao", not a sentence.
    const words = cleaned.split(/\s+/).slice(0, 2);
    if (!words.every(word => /^[A-Z][\w'’-]*$/.test(word))) return '';
    return words.join(' ').slice(0, 60);
  }

  function owner(text) {
    // The marker is case-insensitive; the name it captures is not, so
    // "owner: maya" is not treated as a name but "Owner: Maya" is.
    const patterns = [
      /\b[Oo]wner\s*[:\-]\s*([A-Z][\w'’-]*(?:\s[A-Z][\w'’-]*)?)/,
      /\b[Aa]ssigned to\s+([A-Z][\w'’-]*(?:\s[A-Z][\w'’-]*)?)/,
      /(?:^|[.!?]\s+)([A-Z][\w'’-]*(?:\s[A-Z][\w'’-]*)?)\s+(?:will|is going to|to)\b/
    ];
    // A handle is written the way the team writes it; capitalisation is not a signal.
    // No \b before the @: a word boundary needs a word character on both sides,
    // and the character before a handle is a space.
    const handle = text.match(/(?:^|\s)@([A-Za-z][\w.-]{1,30})/);
    if (handle) return handle[1].slice(0, 60);
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        const name = nameFrom(match[1]);
        if (name) return name;
      }
    }
    return '';
  }

  function atHour(date, hour = DEFAULT_HOUR) {
    const copy = new Date(date.getTime());
    copy.setHours(hour, 0, 0, 0);
    return copy;
  }

  function nextWeekday(now, target) {
    const base = new Date(now.getTime());
    base.setHours(0, 0, 0, 0);
    const current = base.getDay();
    let delta = (target - current + 7) % 7;
    if (delta === 0) delta = 7; // "by Friday" on a Friday means the next one
    const result = new Date(base.getTime());
    result.setDate(result.getDate() + delta);
    return atHour(result);
  }

  function dueDate(text, now) {
    const source = String(text || '');
    const today = new Date(now.getTime());

    // 1. An explicit ISO date wins over any phrase.
    const iso = source.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (iso) {
      const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
      if (!Number.isNaN(date.getTime())) return { date: atHour(date), label: 'explicit date' };
    }

    // 2. "by 12 Dec", "on December 12", "12 December"
    const dayMonth = source.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i);
    const monthDay = source.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/i);
    const named = dayMonth || monthDay;
    if (named) {
      const day = Number(dayMonth ? named[1] : named[2]);
      const monthName = String(dayMonth ? named[2] : named[1]).toLowerCase();
      const month = MONTHS.findIndex(name => name.startsWith(monthName.slice(0, 3)));
      if (month >= 0 && day >= 1 && day <= 31) {
        const date = new Date(today.getFullYear(), month, day);
        if (date.getTime() < today.getTime()) date.setFullYear(date.getFullYear() + 1);
        return { date: atHour(date), label: 'named date' };
      }
    }

    // 3. Relative phrases.
    if (/\btoday\b|\beod\b|end of day/i.test(source)) return { date: atHour(today), label: 'today' };
    if (/\btomorrow\b/i.test(source)) {
      const date = new Date(today.getTime());
      date.setDate(date.getDate() + 1);
      return { date: atHour(date), label: 'tomorrow' };
    }
    if (/\bnext week\b/i.test(source)) {
      const date = new Date(today.getTime());
      date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7));
      return { date: atHour(date), label: 'next week' };
    }

    // 4. A weekday name, with or without "by"/"on"/"this".
    const weekday = source.match(/\b(?:by|on|before|this|next)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i);
    if (weekday) {
      const target = WEEKDAYS.indexOf(weekday[1].toLowerCase());
      if (target >= 0) return { date: nextWeekday(today, target), label: weekday[1].toLowerCase() };
    }

    return { date: null, label: '' };
  }

  function parse(text, now = new Date()) {
    const source = String(text || '');
    const due = dueDate(source, now);
    return {
      text: source.trim(),
      owner: owner(source),
      due: due.date ? due.date.toISOString() : '',
      dueLabel: due.label
    };
  }

  window.TaskMeetActionParse = { parse, owner, dueDate };
})();
