/*
 * TaskMeet local search index.
 *
 * The previous search was `haystack.includes(query)`: no ranking, no phrase
 * support, no field weighting, and it only worked if you typed the substring
 * exactly as stored. This module builds a real inverted index over the vault in
 * memory, on the device, and never sends a query anywhere.
 *
 * Query syntax that works:
 *   sso review          both words, any order, ranked
 *   "security review"   exact phrase
 *   rev*                prefix match
 *   type:decision sso   restrict to decisions | notes | tasks | reminders
 *
 * Public surface: window.TaskMeetSearch
 *   .build(state)        -> Index
 *   .tokenize(text)      -> string[]
 *   .highlight(html)     -> sanitised snippet (only <mark> survives)
 */
(() => {
  'use strict';

  const STOP = new Set(('a an and are as at be been but by can could did do does for from had has have how i if in into is it its ' +
    'me my no not of on or our out over so than that the their them then there these they this to too up us was we were what when ' +
    'where which who why will with would you your').split(' '));

  const FIELD_WEIGHT = { title: 3, body: 1.2, meta: 0.7 };
  const TYPE_ALIASES = { decision: 'decision', decisions: 'decision', note: 'note', notes: 'note', inbox: 'note', task: 'task', tasks: 'task', reminder: 'reminder', reminders: 'reminder' };

  // Light, deliberately conservative folding: enough to match "reviews" with
  // "review" and "shipping" with "ship", without inventing stems that collide.
  function fold(word) {
    let w = word;
    if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
    else if (w.length > 4 && w.endsWith('ses')) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    const before = w;
    if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
    else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
    // "shipping" -> "shipp" -> "ship"; "planned" -> "plann" -> "plan".
    // Only when the strip happened, so a real word like "add" is left alone.
    if (w !== before && /([b-df-hj-np-tv-z])\1$/.test(w)) w = w.slice(0, -1);
    return w;
  }

  function tokenize(text) {
    const raw = String(text || '').toLowerCase().match(/[a-z0-9][a-z0-9'’-]*/g) || [];
    const out = [];
    raw.forEach(word => {
      const clean = word.replace(/['’-]+$/g, '');
      if (!clean || STOP.has(clean)) return;
      out.push({ raw: clean, term: fold(clean) });
    });
    return out;
  }

  function parseQuery(query) {
    const terms = [];
    const phrases = [];
    const types = [];
    const filters = { after: '', before: '', state: '' };
    let rest = String(query || '');
    rest = rest.replace(/\b(after|before):(\d{4}-\d{2}-\d{2})\b/gi, (_, key, value) => {
      filters[key.toLowerCase()] = value;
      return ' ';
    });
    rest = rest.replace(/\bis:(open|done)\b/gi, (_, value) => {
      filters.state = value.toLowerCase();
      return ' ';
    });
    rest = rest.replace(/(\w+):"([^"]*)"/g, (_, key, value) => {
      if (key.toLowerCase() === 'type' && TYPE_ALIASES[value.toLowerCase()]) types.push(TYPE_ALIASES[value.toLowerCase()]);
      return ' ';
    });
    rest = rest.replace(/"([^"]*)"/g, (_, phrase) => {
      const words = tokenize(phrase).map(item => item.term);
      if (words.length) phrases.push(words);
      return ' ';
    });
    rest = rest.replace(/\btype:(\w+)/gi, (_, value) => {
      const type = TYPE_ALIASES[value.toLowerCase()];
      if (type) types.push(type);
      return ' ';
    });
    rest.split(/\s+/).filter(Boolean).forEach(token => {
      const prefix = token.endsWith('*');
      const words = tokenize(prefix ? token.slice(0, -1) : token);
      words.forEach(word => terms.push({ term: word.term, raw: word.raw, prefix }));
    });
    return { terms, phrases, types: [...new Set(types)], filters };
  }

  function documentsFrom(state) {
    const docs = [];
    (state.decisions || []).forEach((decision, index) => {
      if (!Array.isArray(decision)) return;
      const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
      docs.push({
        type: 'decision',
        index,
        title: String(decision[1] || 'Untitled decision'),
        body: String(decision[5] || ''),
        // The indexed title and the displayed title are the same thing here.
        fields: {
          title: String(decision[1] || ''),
          body: String(decision[5] || ''),
          meta: [decision[0], decision[2], decision[3], decision[4], meta.health, meta.alternatives, meta.confidence].filter(Boolean).join(' ')
        },
        date: String(decision[3] || '')
      });
    });
    (state.inbox || []).forEach((note, index) => {
      docs.push({
        type: 'note',
        index,
        title: String(note.text || 'Untitled note').slice(0, 120),
        body: String(note.text || ''),
        // A note has no title of its own: the label above is just the opening of
        // the text. Indexing it as a title too would count every opening word
        // twice and push notes above decisions that state the word in a heading.
        fields: {
          title: String(note.title || ''),
          body: String(note.text || ''),
          meta: [note.type, note.date, note.source].filter(Boolean).join(' ')
        },
        date: String(note.date || note.capturedAt || '')
      });
    });
    (state.tasks || []).forEach((task, index) => {
      docs.push({
        type: 'task',
        index,
        title: String(task.text || 'Untitled task'),
        body: [task.notes, task.context].filter(Boolean).join(' '),
        fields: {
          title: String(task.text || ''),
          body: String(task.notes || ''),
          meta: [task.context, task.owner, task.waitingOn, task.done ? 'done complete completed' : 'open active'].filter(Boolean).join(' ')
        },
        date: String(task.createdAt || '')
      });
    });
    (state.reminders || []).forEach((reminder, index) => {
      docs.push({
        type: 'reminder',
        index,
        title: String(reminder.text || 'Reminder'),
        body: '',
        fields: {
          title: String(reminder.text || ''),
          body: '',
          meta: [reminder.done ? 'done' : 'open', reminder.due].filter(Boolean).join(' ')
        },
        date: String(reminder.due || '')
      });
    });
    // Attachment text, when it was captured: a contract or a log answers its own
    // words instead of only its filename.
    (state.storyMedia || []).forEach((item, index) => {
      if (!item || !item.text) return;
      const owner = String(item.ownerType || 'story');
      const label = owner === 'decision' ? 'decision' : owner === 'note' ? 'note' : owner === 'task' ? 'follow-up' : 'story';
      docs.push({
        type: 'attachment',
        index,
        title: String(item.name || 'Attachment'),
        date: '',
        fields: {
          title: String(item.name || ''),
          body: String(item.text || ''),
          meta: [label, String(item.ownerId || ''), String(item.mime || '')]
        }
      });
    });

    return docs;
  }

  class Index {
    constructor(docs) {
      this.docs = docs;
      this.postings = new Map(); // term -> Map(docIndex -> {title, body, meta})
      this.prefixes = new Map(); // 1..4 char prefix -> Set(term)
      this.trigrams = new Map(); // 3-char slice -> terms that contain it, for fuzzy fallback
      docs.forEach((doc, docIndex) => {
        ['title', 'body', 'meta'].forEach(field => {
          tokenize(doc.fields[field]).forEach(({ term }) => {
            let entry = this.postings.get(term);
            if (!entry) { entry = new Map(); this.postings.set(term, entry); }
            const counts = entry.get(docIndex) || { title: 0, body: 0, meta: 0 };
            counts[field] += 1;
            entry.set(docIndex, counts);
            for (let size = 1; size <= Math.min(4, term.length); size += 1) {
              const prefix = term.slice(0, size);
              if (!this.prefixes.has(prefix)) this.prefixes.set(prefix, new Set());
              this.prefixes.get(prefix).add(term);
            }
            if (term.length >= 4) {
              for (let at = 0; at <= term.length - 3; at += 1) {
                const slice = term.slice(at, at + 3);
                if (!this.trigrams.has(slice)) this.trigrams.set(slice, new Set());
                this.trigrams.get(slice).add(term);
              }
            }
          });
        });
      });
    }

    // Rebuild from stored postings: the expensive half of the constructor is the
    // tokenising, and a persisted index has already paid for it.
    static fromPostings({ docs, postings }) {
      const index = Object.create(Index.prototype);
      index.docs = docs;
      index.postings = postings;
      index.prefixes = new Map();
      index.trigrams = new Map();
      postings.forEach((_entry, term) => {
        for (let size = 1; size <= Math.min(4, term.length); size += 1) {
          const prefix = term.slice(0, size);
          if (!index.prefixes.has(prefix)) index.prefixes.set(prefix, new Set());
          index.prefixes.get(prefix).add(term);
        }
        if (term.length >= 4) {
          for (let at = 0; at <= term.length - 3; at += 1) {
            const slice = term.slice(at, at + 3);
            if (!index.trigrams.has(slice)) index.trigrams.set(slice, new Set());
            index.trigrams.get(slice).add(term);
          }
        }
      });
      return index;
    }

    expand(term, prefix) {
      if (!prefix) return [term];
      const matches = this.prefixes.get(term.slice(0, Math.min(4, term.length)));
      if (!matches) return [term];
      const hits = [...matches].filter(candidate => candidate.startsWith(term));
      return hits.length ? hits : [term];
    }

    // Typo tolerance: when a term has no postings, look for vocabulary that shares
    // most of its trigrams. Deliberately narrow — Dice coefficient >= 0.5 and only
    // the three closest terms — because a wrong correction is worse than no result.
    nearTerms(term) {
      if (!this.trigrams || term.length < 4) return [];
      const own = new Set();
      for (let at = 0; at <= term.length - 3; at += 1) own.add(term.slice(at, at + 3));
      if (!own.size) return [];
      const shared = new Map();
      own.forEach(slice => {
        const terms = this.trigrams.get(slice);
        if (!terms) return;
        terms.forEach(candidate => shared.set(candidate, (shared.get(candidate) || 0) + 1));
      });
      const scored = [];
      shared.forEach((hits, candidate) => {
        const candidateTrigrams = candidate.length - 2;
        const dice = (2 * hits) / (own.size + candidateTrigrams);
        if (dice >= 0.5) scored.push({ candidate, dice });
      });
      return scored.sort((a, b) => b.dice - a.dice || a.candidate.localeCompare(b.candidate)).slice(0, 3).map(item => item.candidate);
    }

    search(query, options = {}) {
      const limit = options.limit || 20;
      const { terms, phrases, types, filters } = parseQuery(query);
      if (!terms.length && !phrases.length) return [];
      const total = this.docs.length || 1;
      const scores = new Map();

      const bump = (docIndex, amount) => scores.set(docIndex, (scores.get(docIndex) || 0) + amount);

      terms.forEach(({ term, prefix }) => {
        const variants = this.expand(term, prefix);
        variants.forEach(variant => {
          const entry = this.postings.get(variant);
          if (!entry) return;
          const idf = Math.log(1 + total / entry.size);
          entry.forEach((counts, docIndex) => {
            const weighted = counts.title * FIELD_WEIGHT.title + counts.body * FIELD_WEIGHT.body + counts.meta * FIELD_WEIGHT.meta;
            // Saturating term frequency: the tenth mention is worth less than the second.
            bump(docIndex, idf * (weighted / (weighted + 1.6)) * (prefix && variant !== term ? 0.6 : 1));
          });
        });
      });

      // A quoted phrase is a query in its own right: `"security review"` has no
      // loose terms, and used to score nothing because it only ever added a bonus
      // to documents a term had already found.
      phrases.forEach(phrase => {
        const phraseText = phrase.join(' ');
        this.docs.forEach((doc, docIndex) => {
          const haystack = ` ${tokenize(`${doc.fields.title} ${doc.fields.body} ${doc.fields.meta}`).map(item => item.term).join(' ')} `;
          if (!haystack.includes(` ${phraseText} `)) return;
          const inTitle = ` ${tokenize(doc.fields.title).map(item => item.term).join(' ')} `.includes(` ${phraseText} `);
          bump(docIndex, inTitle ? 5 : 3);
        });
      });

      // Nothing matched: try the nearest words in the vocabulary before giving up.
      let corrected = [];
      if (!scores.size && !options.noFuzzy) {
        terms.forEach(({ term }) => {
          this.nearTerms(term).forEach(near => {
            if (!corrected.includes(near)) corrected.push(near);
          });
        });
        if (corrected.length) {
          return this.search(corrected.join(' '), { ...options, noFuzzy: true }).map(hit => ({ ...hit, corrected: corrected.join(' ') }));
        }
      }

      const wanted = types.length ? types : null;
      const day = doc => {
        const raw = String(doc.date || '');
        const iso = raw.match(/^\d{4}-\d{2}-\d{2}/);
        if (iso) return iso[0];
        const parsed = new Date(raw);
        return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
      };
      const results = [];
      scores.forEach((score, docIndex) => {
        const doc = this.docs[docIndex];
        if (wanted && !wanted.includes(doc.type)) return;
        // after:/before: compare calendar days; a record with no readable date
        // cannot satisfy either, so it drops out rather than being assumed recent.
        if (filters.after || filters.before) {
          const date = day(doc);
          if (!date) return;
          if (filters.after && date < filters.after) return;
          if (filters.before && date > filters.before) return;
        }
        if (filters.state) {
          const open = doc.type === 'task' || doc.type === 'reminder'
            ? !/\bdone\b/.test(String(doc.fields?.meta || ''))
            : !/\bsuperseded\b/i.test(String(doc.fields?.meta || ''));
          if (filters.state === 'open' && !open) return;
          if (filters.state === 'done' && open) return;
        }
        results.push({
          type: doc.type,
          index: doc.index,
          title: doc.title,
          score: Number(score.toFixed(4)),
          snippet: snippetFor(doc, terms.map(item => item.term))
        });
      });
      results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
      return results.slice(0, limit);
    }
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  function snippetFor(doc, terms) {
    const source = String(doc.body || doc.title || '');
    if (!source) return '';
    const lower = source.toLowerCase();
    let at = -1;
    terms.forEach(term => {
      if (at !== -1) return;
      const found = lower.indexOf(term);
      if (found !== -1) at = found;
    });
    const start = at > 70 ? at - 70 : 0;
    const text = source.slice(start, start + 190);
    const escaped = escapeHTML(text).replace(/[.*+?^${}()|[\]\\]/g, char => char);
    let html = escaped;
    terms.forEach(term => {
      if (!term) return;
      const safe = escapeHTML(term).replace(/[.*+?^${}()|[\]\\]/g, char => `\\${char}`);
      html = html.replace(new RegExp(`(${safe}\\w*)`, 'gi'), '<mark>$1</mark>');
    });
    return `${start > 0 ? '…' : ''}${html}${source.length > start + 190 ? '…' : ''}`;
  }

  // How alike are two sentences? Used to catch the same decision being logged twice.
  // Cosine over the folded term sets, with the stop words dropped: cheap, symmetric,
  // and good enough to warn without blocking.
  function similarity(a, b) {
    const setOf = text => new Set(tokenize(text).map(item => item.term));
    const left = setOf(a);
    const right = setOf(b);
    if (!left.size || !right.size) return 0;
    let shared = 0;
    left.forEach(term => { if (right.has(term)) shared += 1; });
    return Number((shared / Math.sqrt(left.size * right.size)).toFixed(3));
  }

  window.TaskMeetSearch = {
    build: state => new Index(documentsFrom(state)),
    tokenize: text => tokenize(text).map(item => item.term),
    parseQuery,
    escapeHTML,
    snippetFor,
    similarity,
    Index
  };
})();
