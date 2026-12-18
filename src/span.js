const fs = require("node:fs");
const path = require("node:path");

const SPAN_INTERVAL_SECONDS = 120;
const GAP_FILL_SECONDS = 300;
const MAX_SPAN_SECONDS = 6 * 60 * 60;

/**
 * Path of the per-conversation span file. One file per chat so parallel chats never race on a shared state file.
 * @param {string} dir - Spans directory.
 * @param {string} conversationId
 * @returns {string}
 */
function spanFilePath(dir, conversationId) {
  return path.join(dir, `${String(conversationId).replace(/[^\w-]/g, "_")}.json`);
}

/**
 * Reads a conversation's span state.
 * @param {string} dir
 * @param {string} conversationId
 * @returns {{start?: number, lastEnd?: number}}
 */
function readSpan(dir, conversationId) {
  try {
    return JSON.parse(fs.readFileSync(spanFilePath(dir, conversationId), "utf8"));
  } catch {
    return {};
  }
}

/**
 * Writes a conversation's span state.
 * @param {string} dir
 * @param {string} conversationId
 * @param {{start?: number, lastEnd?: number}} span
 */
function writeSpan(dir, conversationId, span) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(spanFilePath(dir, conversationId), `${JSON.stringify(span)}\n`);
}

/**
 * Deletes span files untouched for longer than the max span (chats that ended without a stop hook).
 * @param {string} dir
 * @param {number} now - Unix seconds.
 */
function pruneSpans(dir, now) {
  if (!fs.existsSync(dir)) {
    return;
  }

  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    if (now - fs.statSync(file).mtimeMs / 1000 > MAX_SPAN_SECONDS) {
      fs.rmSync(file, { force: true });
    }
  }
}

/**
 * Heartbeat times covering a finished turn. Starts at the previous turn's end when the gap is
 * within `gapFillSeconds`, then one beat every `intervalSeconds` through `end` (inclusive).
 * @param {{start?: number, lastEnd?: number}} span - Saved span state.
 * @param {number} end - Turn end, unix seconds.
 * @param {{intervalSeconds?: number, gapFillSeconds?: number}} [options]
 * @returns {number[]} Ascending unix seconds; empty when there is no usable start.
 */
function spanHeartbeatTimes(span, end, options = {}) {
  const intervalSeconds = options.intervalSeconds || SPAN_INTERVAL_SECONDS;
  const gapFillSeconds = options.gapFillSeconds ?? GAP_FILL_SECONDS;

  if (!Number.isFinite(span.start) || span.start > end || end - span.start > MAX_SPAN_SECONDS) {
    return [];
  }

  const hasGapFill = Number.isFinite(span.lastEnd) && span.lastEnd <= span.start && span.start - span.lastEnd <= gapFillSeconds;
  const from = hasGapFill ? span.lastEnd : span.start;
  const times = [];

  for (let t = from; t < end; t += intervalSeconds) {
    times.push(t);
  }

  times.push(end);
  return times;
}

module.exports = {
  SPAN_INTERVAL_SECONDS,
  GAP_FILL_SECONDS,
  MAX_SPAN_SECONDS,
  readSpan,
  writeSpan,
  pruneSpans,
  spanHeartbeatTimes,
};
