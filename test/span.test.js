const assert = require("node:assert/strict");
const test = require("node:test");

const { spanHeartbeatTimes, MAX_SPAN_SECONDS } = require("../src/span");

test("a 40 minute turn gets a heartbeat every 2 minutes so WakaTime never sees a 15 minute gap", () => {
  const times = spanHeartbeatTimes({ start: 1000 }, 1000 + 40 * 60);

  assert.equal(times[0], 1000);
  assert.equal(times.at(-1), 1000 + 40 * 60);
  assert.equal(times.length, 21);
  assert.ok(times.every((t, i) => i === 0 || t - times[i - 1] <= 120));
});

test("a gap of 5 minutes or less since the last turn is filled, a longer gap is not", () => {
  assert.equal(spanHeartbeatTimes({ start: 1300, lastEnd: 1000 }, 1400)[0], 1000);
  assert.equal(spanHeartbeatTimes({ start: 1301, lastEnd: 1000 }, 1400)[0], 1301);
});

test("no start, a start after the end, or a stale start sends nothing", () => {
  assert.deepEqual(spanHeartbeatTimes({}, 1000), []);
  assert.deepEqual(spanHeartbeatTimes({ start: 2000 }, 1000), []);
  assert.deepEqual(spanHeartbeatTimes({ start: 0 }, MAX_SPAN_SECONDS + 1), []);
});
