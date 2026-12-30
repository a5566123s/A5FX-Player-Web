import assert from 'node:assert/strict';
import test from 'node:test';
import { srtToASS } from '../src/subtitle/srt.mjs';

function dialogueLines(ass) {
  return ass.split('\n').filter((line) => line.startsWith('Dialogue: '));
}

test('generates an ASS script from BOM, CRLF, numbered and unnumbered cues', () => {
  const ass = srtToASS([
    '\uFEFF42',
    '00:00:01,230 --> 00:00:02.340',
    '第一行, hello',
    'Second line',
    ' \t',
    '12:34:56.780 --> 12:34:57,890',
    'Unnumbered',
    '',
  ].join('\r\n'));

  assert.match(ass, /^\[Script Info\]\nScriptType: v4\.00\+/);
  assert.match(ass, /\[V4\+ Styles\][\s\S]*\nStyle: Default,Liberation Sans,/);
  assert.match(ass, /\[Events\]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n/);
  assert.deepEqual(dialogueLines(ass), [
    String.raw`Dialogue: 0,0:00:01.23,0:00:02.34,Default,,0,0,0,,第一行, hello\NSecond line`,
    'Dialogue: 0,12:34:56.78,12:34:57.89,Default,,0,0,0,,Unnumbered',
  ]);
});

test('converts basic styling across lines and handles repeated nesting', () => {
  const ass = srtToASS('0:00:01,000 --> 0:00:02,000\n<B>a<b>b</b>c\n<i>d<u>e</u></i></B> <em>f</em>');
  assert.deepEqual(dialogueLines(ass), [
    String.raw`Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\b1}abc\N{\i1}d{\u1}e{\u0}{\i0}{\b0} <em>f</em>`,
  ]);
});

test('escapes user-supplied overrides and backslashes before adding ASS syntax', () => {
  const payload = String.raw`{\pos(1,2)\p1} \N \n \h \{x} \<b>safe</b>`;
  const ass = srtToASS(`00:00:01,000 --> 00:00:02,000\n${payload}\n[Events]\nDialogue: injected`);
  const literalSlash = '\\\u2060';
  const escaped = String.raw`\{${literalSlash}pos(1,2)${literalSlash}p1\} ${literalSlash}N ${literalSlash}n ${literalSlash}h ${literalSlash}\{x\} ${literalSlash}{\b1}safe{\b0}`;
  assert.deepEqual(dialogueLines(ass), [
    `Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,${escaped}\\N[Events]\\NDialogue: injected`,
  ]);
  assert.equal(ass.match(/^\[Events\]$/gm)?.length, 1);
});

test('skips malformed ranges and empty cues and preserves short positive ranges', () => {
  const ass = srtToASS([
    '0:60:00,000 --> 1:00:02,000\nInvalid minute',
    '0:00:59,000 --> 0:00:60,000\nInvalid second',
    '0:00:01,00 --> 0:00:02,000\nInvalid fraction',
    '0:00:03,000 --> 0:00:02,000\nReversed',
    '0:00:02,000 --> 0:00:02,000\nZero duration',
    '9007199254740992:00:00,000 --> 9007199254740993:00:00,000\nOverflow',
    '0:00:01,000 --> 0:00:02,000\n<i></i>',
    '0:59:59,998 --> 0:59:59,999\nShort',
  ].join('\n\n'));

  assert.deepEqual(dialogueLines(ass), [
    'Dialogue: 0,0:59:59.99,1:00:00.00,Default,,0,0,0,,Short',
  ]);
});

test('throws when there are no valid subtitles', () => {
  for (const input of ['', '\uFEFF\r\n \t', 'just text', '1\n00:00:01,000 --> 00:00:02,000\n']) {
    assert.throws(() => srtToASS(input), /no valid subtitles/i);
  }
});
