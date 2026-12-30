import assert from 'node:assert/strict';
import test from 'node:test';
import { packetBoundary, segmentIndex } from '../src/subtitle/edge-mp4.mjs';
import { withinMovie } from '../src/subtitle/edge-stream.mjs';

for (const { label, scale, frames } of [
  { label: '23.976', scale: 24_000, frames: 239 },
  { label: '29.97', scale: 30_000, frames: 299 },
  { label: '59.94', scale: 60_000, frames: 599 },
]) {
  test(`withinMovie preserves ${label} fps frame positions across loops`, () => {
    const frameTicks = 1001;
    const movieTicks = frames * frameTicks;
    const duration = movieTicks / scale;

    for (const round of [0, 1, 2, 17, 100_000]) {
      const startTicks = round * movieTicks;
      assert.equal(withinMovie(startTicks / scale, duration), 0, `loop ${round} start`);

      for (const frame of [1, 2, Math.floor(frames / 2), frames - 1]) {
        const localTicks = frame * frameTicks;
        const actual = withinMovie((startTicks + localTicks) / scale, duration);
        const expected = localTicks / scale;
        assert.ok(Math.abs(actual - expected) < 1e-9,
          `loop ${round}, frame ${frame}: expected ${expected}, got ${actual}`);
      }
    }
  });
}

test('withinMovie snaps to the next loop only within one microsecond of its start', () => {
  const duration = 1001 / 100;
  const boundary = 11 * duration;
  assert.equal(withinMovie(boundary - 0.5e-6, duration), 0);
  assert.ok(Math.abs(withinMovie(boundary - 2e-6, duration) - (duration - 2e-6)) < 1e-12);
  assert.ok(Math.abs(withinMovie(boundary + 2e-6, duration) - 2e-6) < 1e-12);
});

test('withinMovie preserves the input before duration or playback time is available', () => {
  assert.equal(withinMovie(12.5, undefined), 12.5);
  assert.equal(withinMovie(12.5, 0), 12.5);
  assert.equal(withinMovie(null, 10), null);
  assert.equal(withinMovie(undefined, 10), undefined);
});

test('packetBoundary rounds AAC positions below, at, and above half a packet', () => {
  const packet = 1024;
  const aligned = 240 * packet;
  assert.equal(packetBoundary(1, aligned, packet), aligned);
  assert.equal(packetBoundary(1, aligned + 511, packet), aligned);
  assert.equal(packetBoundary(1, aligned + 512, packet), aligned + packet);
  assert.equal(packetBoundary(1, aligned + 513, packet), aligned + packet);
});

test('packetBoundary rounds each absolute AAC boundary without accumulating drift', () => {
  const packet = 1024;
  const movieTicks = 240_240; // 120 frames at 24000/1001 fps and 48 kHz audio.
  const expectedPackets = [0, 235, 469, 704, 938, 1173, 1408];
  for (const [round, packets] of expectedPackets.entries()) {
    assert.equal(packetBoundary(round, movieTicks, packet), packets * packet, `loop ${round}`);
  }

  for (const round of [127, 1024, 100_000]) {
    const actual = packetBoundary(round, movieTicks, packet);
    assert.equal(actual % packet, 0, `loop ${round} packet alignment`);
    const error = actual - round * movieTicks;
    assert.ok(error > -packet / 2 && error <= packet / 2, `loop ${round} error: ${error}`);
  }
});

function mp4Box(type, ...children) {
  const size = 8 + children.reduce((total, child) => total + child.length, 0);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(size);
  header.write(type, 4, 'ascii');
  return Buffer.concat([header, ...children]);
}

const unsupportedMp4 = { message: '连续缓冲不支持此 MP4 时间表或轨道布局' };
const mdat = mp4Box('mdat');
const moov = mp4Box('moov');
const oversized = mp4Box('mdat');
oversized.writeUInt32BE(oversized.length + 1);
const truncatedExtended = mp4Box('mdat');
truncatedExtended.writeUInt32BE(1);

for (const { label, parts, expected = unsupportedMp4 } of [
  { label: 'an empty file', parts: [] },
  { label: 'a box extending beyond the file', parts: [oversized] },
  { label: 'a truncated extended-size header', parts: [truncatedExtended], expected: RangeError },
  { label: 'missing movie metadata', parts: [mdat] },
  { label: 'missing media data', parts: [moov] },
  { label: 'duplicate media data boxes', parts: [mdat, mdat, moov] },
  { label: 'fragmented movie metadata', parts: [mdat, mp4Box('moov', mp4Box('mvex'))] },
  { label: 'movie metadata without tracks', parts: [mdat, moov] },
]) {
  test(`segmentIndex rejects ${label}`, async () => {
    await assert.rejects(segmentIndex(new Blob(parts)), expected);
  });
}
