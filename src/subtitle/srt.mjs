const ASS_HEADER = `[Script Info]
ScriptType: v4.00+
PlayResX: 384
PlayResY: 288
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Liberation Sans,20,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,12,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

const TIME_RANGE = /^(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})[ \t]*-->[ \t]*(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})$/;
const STYLE_TAG = /<(\/?)([biu])>/gi;

function milliseconds(hours, minutes, seconds, fraction) {
  return Number(hours) * 3_600_000 + Number(minutes) * 60_000
    + Number(seconds) * 1_000 + Number(fraction);
}

function formatAssTime(centiseconds) {
  const hours = Math.floor(centiseconds / 360_000);
  const minutes = Math.floor(centiseconds / 6_000) % 60;
  const seconds = Math.floor(centiseconds / 100) % 60;
  const fraction = centiseconds % 100;
  const twoDigits = (value) => String(value).padStart(2, '0');
  return `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}.${twoDigits(fraction)}`;
}

function escapeAssText(text) {
  // A word joiner keeps a literal backslash from forming a libass escape.
  return text.replaceAll('\\', '\\\u2060')
    .replace(/[{}]/g, '\\$&')
    .replaceAll('\n', '\\N');
}

function formatAssText(text) {
  const depth = { b: 0, i: 0, u: 0 };
  let result = '';
  let offset = 0;
  for (const match of text.matchAll(STYLE_TAG)) {
    result += escapeAssText(text.slice(offset, match.index));
    offset = match.index + match[0].length;

    const tag = match[2].toLowerCase();
    const wasEnabled = depth[tag] > 0;
    depth[tag] = Math.max(0, depth[tag] + (match[1] ? -1 : 1));
    const enabled = depth[tag] > 0;
    if (enabled !== wasEnabled) result += `{\\${tag}${enabled ? 1 : 0}}`;
  }
  return result + escapeAssText(text.slice(offset));
}

export function srtToASS(text, cues) {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    .replaceAll('\0', '')
    .replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, '');
  const events = [];

  for (const block of normalized.split(/\n(?:[ \t]*\n)+/)) {
    const lines = block.split('\n');
    const timeLine = /^\d+$/.test(lines[0].trim()) ? 1 : 0;
    const match = lines[timeLine]?.trim().match(TIME_RANGE);
    if (!match) continue;

    const [, startHours, startMinutes, startSeconds, startFraction,
      endHours, endMinutes, endSeconds, endFraction] = match;
    const start = milliseconds(startHours, startMinutes, startSeconds, startFraction);
    const end = milliseconds(endHours, endMinutes, endSeconds, endFraction);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start) continue;

    const body = lines.slice(timeLine + 1).join('\n');
    if (!body.replace(STYLE_TAG, '').trim()) continue;

    cues?.push({start,end,body});
    // Round outward so a positive SRT interval stays visible at ASS precision.
    const assStart = formatAssTime(Math.floor(start / 10));
    const assEnd = formatAssTime(Math.ceil(end / 10));
    events.push(`Dialogue: 0,${assStart},${assEnd},Default,,0,0,0,,${formatAssText(body)}`);
  }

  if (events.length === 0) throw new Error('SRT contains no valid subtitles');
  return `${ASS_HEADER}${events.join('\n')}\n`;
}
