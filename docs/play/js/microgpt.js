/*
 * TaskMeet text lens (formerly the DayDoc MicroGPT companion)
 * A tiny, offline text lens—not a neural language model. It uses transparent
 * phrase matching so it loads instantly and never sends notes anywhere.
 */
(() => {
  'use strict';

  const DECISION = /\b(we decided|decided to|let['’]?s go with|final call is|agreed to|we agreed|the decision is|we will use|we chose|we choose|approved|will adopt|going with)\b/i;
  const ACTION = /\b(action item|follow[- ]?up|need to|needs to|should|will (?:send|review|confirm|share|schedule|update|check|draft|create|deliver|ask|contact|prepare|finish)|owner:|by (?:monday|tuesday|wednesday|thursday|friday|tomorrow|next week))\b/i;
  const STOP = new Set(['about', 'after', 'again', 'also', 'because', 'being', 'could', 'decided', 'doing', 'from', 'have', 'into', 'just', 'more', 'need', 'should', 'that', 'their', 'there', 'these', 'they', 'this', 'those', 'through', 'using', 'very', 'want', 'were', 'what', 'when', 'where', 'which', 'while', 'with', 'would', 'your']);

  function sentencesOf(text) {
    return String(text || '').replace(/\r/g, '').split(/(?<=[.!?])\s+|\n+/).map(line => line.trim()).filter(Boolean);
  }

  function cleanCandidate(sentence) {
    return sentence
      .replace(/^(?:[-*•]\s*)?(?:we decided(?: to)?|let['’]?s go with|final call is|we agreed(?: to)?|agreed to|the decision is|we will use|we chose|we choose|going with)\s*/i, '')
      .replace(/^(?:that\s+)/i, '')
      .replace(/[.!?]+$/, '')
      .trim();
  }

  function titleFor(sentence) {
    const clean = cleanCandidate(sentence);
    if (!clean) return sentence.slice(0, 90);
    return clean.charAt(0).toUpperCase() + clean.slice(1, 110);
  }

  function summarize(text, sentences) {
    const meaningful = sentences.find(s => s.replace(/\W/g, '').length > 24) || sentences[0] || '';
    if (!meaningful) return 'Add a few lines to see a local, evidence-led brief.';
    const words = meaningful.split(/\s+/);
    return words.length > 34 ? `${words.slice(0, 34).join(' ')}…` : meaningful;
  }

  function themes(text) {
    const counts = new Map();
    const words = String(text).toLowerCase().match(/[a-z][a-z'-]{3,}/g) || [];
    words.forEach(word => {
      const normalized = word.replace(/['-]/g, '');
      if (!STOP.has(normalized) && !/^\d+$/.test(normalized)) counts.set(normalized, (counts.get(normalized) || 0) + 1);
    });
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([word]) => word);
  }

  function analyze(text) {
    const sentences = sentencesOf(text);
    const decisions = sentences.filter(sentence => DECISION.test(sentence)).map(sentence => ({
      source: sentence,
      title: titleFor(sentence)
    }));
    const actions = [...new Set(sentences.filter(sentence => ACTION.test(sentence) && !DECISION.test(sentence)))];
    const questions = sentences.filter(sentence => /\?$/.test(sentence) || /\b(unclear|open question|need to decide|not yet decided|follow up on)\b/i.test(sentence));
    const topics = themes(text);
    const hasContrasts = /\b(alternative|instead|rather than|versus|\bvs\.?\b|trade[- ]off)\b/i.test(text);
    const hasConcern = /\b(risk|concern|blocker|trade[- ]off|cost|delay|security)\b/i.test(text);
    return {
      summary: summarize(text, sentences),
      decisions,
      actions,
      questions: [...new Set(questions)].slice(0, 4),
      topics,
      signals: [
        decisions.length ? `${decisions.length} decision signal${decisions.length === 1 ? '' : 's'}` : 'No clear decision phrase',
        actions.length ? `${actions.length} possible follow-up${actions.length === 1 ? '' : 's'}` : 'No explicit follow-up found',
        hasContrasts ? 'Alternatives mentioned' : 'Alternatives not explicit',
        hasConcern ? 'Risk or constraint mentioned' : 'No explicit risk phrase'
      ]
    };
  }

  function makeStory(vault) {
    const decisions = Array.isArray(vault?.decisions) ? vault.decisions : [];
    const notes = Array.isArray(vault?.inbox) ? vault.inbox : [];
    const tasks = Array.isArray(vault?.tasks) ? vault.tasks : [];
    const parts = [];
    const sources = [];
    const quote = value => {
      const clean = String(value || '').replace(/\s+/g, ' ').trim();
      return clean.length > 150 ? `${clean.slice(0, 147).trim()}…` : clean;
    };

    if (notes[0]?.text) {
      const note = notes[0];
      parts.push(`It started with “${quote(note.text)}”${note.type ? `, captured as a ${String(note.type).toLowerCase()}` : ''}${note.date ? ` on ${note.date}` : ''}.`);
      sources.push(`${note.type || 'Note'}${note.date ? ` · ${note.date}` : ''}`);
    }

    const accepted = decisions.find(item => item[2] === 'Accepted');
    const proposed = decisions.find(item => item[2] === 'Proposed');
    if (accepted) {
      const rationale = quote(accepted[5]);
      parts.push(`The team settled on “${quote(accepted[1])}.”${rationale ? ` The recorded reason: ${rationale}` : ''}`);
      sources.push(`${accepted[0]} · ${accepted[3]} · ${accepted[4]}`);
    } else if (proposed) {
      parts.push(`One choice is still taking shape: “${quote(proposed[1])}.” It remains proposed, so it is not yet a settled decision.`);
      sources.push(`${proposed[0]} · proposed`);
    }

    const nextTask = tasks.find(task => !task.done);
    if (nextTask) {
      parts.push(`The next step is “${quote(nextTask.text)}”${nextTask.due ? `, due ${new Date(nextTask.due).toLocaleString()}` : ''}.`);
      sources.push('Open task');
    }

    if (!parts.length) {
      return { text: 'Your story starts with a note, a decision, or a task. Add one to your vault, then come back to see the thread take shape.', sources: [] };
    }
    return { text: parts.join('\n\n'), sources };
  }

  window.DayDocLens = Object.freeze({
    analyze,
    makeStory
  });
})();
