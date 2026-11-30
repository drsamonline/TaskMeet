/*
 * TaskMeet — voice memos.
 *
 * A meeting often arrives as a spoken note before it arrives as text. This records one
 * on the device, attaches it to the note, and plays it back later. Nothing is uploaded
 * and nothing is transcribed: transcription needs a model and a licence, which this
 * repository does not ship — so the app records, names, stores and plays, and says
 * plainly that there is no transcript.
 *
 * Public surface: window.TaskMeetRecorder
 *   .pickMime() -> a supported mime type, or '' when the browser cannot record
 *   .supported() -> boolean
 *   .formatDuration(ms) -> "1:07"
 *   .nameFor(date) -> "Voice memo 30 Nov, 10:42"
 *   .MAX_MS
 */
(() => {
  'use strict';

  const MAX_MS = 10 * 60 * 1000;
  const CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/mpeg'];

  function supported() {
    return typeof window.MediaRecorder === 'function' && Boolean(navigator.mediaDevices?.getUserMedia);
  }

  function pickMime() {
    if (typeof window.MediaRecorder !== 'function') return '';
    if (typeof window.MediaRecorder.isTypeSupported !== 'function') return '';
    return CANDIDATES.find(type => window.MediaRecorder.isTypeSupported(type)) || '';
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.round(Number(ms) / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function nameFor(date = new Date()) {
    const when = date instanceof Date ? date : new Date(date);
    const hours = String(when.getHours()).padStart(2, '0');
    const minutes = String(when.getMinutes()).padStart(2, '0');
    return `Voice memo ${when.getDate()} ${MONTHS[when.getMonth()]}, ${hours}:${minutes}`;
  }

  window.TaskMeetRecorder = { supported, pickMime, formatDuration, nameFor, MAX_MS, candidates: CANDIDATES.slice() };
})();
