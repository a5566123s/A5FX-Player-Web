function eventFields(value, count, textColumn) {
  if (textColumn < 0) return value.split(',');

  // Text can contain commas, so read the other columns from the two ends.
  const fields = new Array(count);
  let start = 0;
  let end = value.length;
  for (let column = 0; column < textColumn; column++) {
    const comma = value.indexOf(',', start);
    if (comma < 0) return [];
    fields[column] = value.slice(start, comma);
    start = comma + 1;
  }
  for (let column = count - 1; column > textColumn; column--) {
    const comma = value.lastIndexOf(',', end - 1);
    if (comma < start || comma >= end) return [];
    fields[column] = value.slice(comma + 1, end);
    end = comma;
  }
  fields[textColumn] = value.slice(start, end);
  return fields;
}

function addFont(fonts, name) {
  const key = name.replace(/^@/, '').normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
  if (key && !fonts.has(key)) fonts.set(key, name);
}

function* contentTags(block) {
  let depth = 0;
  for (const [token, tag, name, scale] of block.matchAll(
    /\\(fn|r)((?:[^\\()]|\([^\\()]*\))*)|\\p\s*([+-]?\d+)(?=\s*(?:\\|$))|[()]/gi,
  )) {
    if (token === '(') depth++;
    else if (token === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) yield [tag?.toLowerCase() ?? 'p', name?.trim() ?? scale];
  }
}

export function usage(text) {
  const styles = new Map();
  const declared = new Map();
  const dialogues = [];
  let section = '';
  let columns = [];

  for (const line of text.split(/\r\n|\n|\r/)) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header) {
      const name = header[1].trim().toLowerCase();
      section = /^v4\+*\s+styles$/.test(name) ? 'styles' : name === 'events' ? 'events' : '';
      columns = section === 'styles' ? ['name', 'fontname'] :
        ['', '', '', 'style', '', '', '', '', '', 'text'];
      continue;
    }
    if (!section) continue;

    const record = /^\s*(format|style|dialogue)\s*:(.*)$/i.exec(line);
    if (!record) continue;
    const [, type, value] = record;
    switch (type.toLowerCase()) {
      case 'format':
        columns = value.split(',').map(column => column.trim().toLowerCase());
        break;
      case 'style': {
        if (section !== 'styles') break;
        const fields = value.split(',');
        const name = fields[columns.indexOf('name')]?.trim();
        const font = fields[columns.indexOf('fontname')]?.trim();
        if (name) declared.set(name.toLowerCase(), font);
        if (font) addFont(styles, font);
        break;
      }
      case 'dialogue': {
        if (section !== 'events') break;
        const textColumn = columns.indexOf('text');
        const fields = eventFields(value, columns.length, textColumn);
        const style = fields[columns.indexOf('style')]?.trim();
        dialogues.push({ style: style === '' ? 'Default' : style, body: fields[textColumn] ?? '' });
        break;
      }
    }
  }

  const used = new Map();
  const inline = new Map();
  const unresolved = new Map();
  const textFonts = new Map();
  const drawingFonts = new Map();
  function useStyle(name) {
    if (!name) return;
    const key = name.toLowerCase();
    if (declared.has(key)) {
      const font = declared.get(key);
      if (font) addFont(used, font);
    } else if (!unresolved.has(key)) {
      unresolved.set(key, name);
    }
  }

  for (const { style, body } of dialogues) {
    useStyle(style);
    const baseFont = declared.get(style?.toLowerCase());
    let styleFont = baseFont;
    let currentFont = baseFont;
    let drawing = false;
    let start = 0;

    function useContent(end) {
      if (!currentFont) return;
      const content = body.slice(start, end);
      if (drawing) {
        if (/(?:^|\s)(?:[mnlbsp]\s*[+-]?(?:\d|\.\d)|c(?=\s|$))/i.test(content)) {
          addFont(drawingFonts, currentFont);
        }
      } else if (content.replace(/\\[nh]/gi, '').trim()) {
        addFont(textFonts, currentFont);
      }
    }

    for (const { 0: block, index } of body.matchAll(/\{[^{}]*\}/g)) {
      useContent(index);
      start = index + block.length;
      // A closing transform parenthesis can follow a tag name argument.
      for (const [, tag, argument] of block.matchAll(/\\(fn|r)((?:[^\\}()]|\([^\\}()]*\))*)/gi)) {
        const name = argument.trim();
        if (tag.toLowerCase() === 'r') {
          useStyle(name || style);
        } else if (name) {
          addFont(inline, name);
          addFont(used, name);
        }
      }
      for (const [tag, argument] of contentTags(block.slice(1, -1))) {
        if (tag === 'p') {
          drawing = Number(argument) > 0;
        } else if (tag === 'r') {
          const key = argument.toLowerCase();
          styleFont = declared.has(key) ? declared.get(key) : baseFont;
          currentFont = styleFont;
        } else {
          currentFont = argument || styleFont;
        }
      }
    }
    useContent(body.length);
  }

  return {
    styles: [...styles.values()],
    used: [...used.values()],
    inline: [...inline.values()],
    unresolved: [...unresolved.values()],
    events: dialogues.length,
    textFonts: [...textFonts.values()],
    drawingFonts: [...drawingFonts.values()],
  };
}
