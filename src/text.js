const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export const decodeEntities = (s) =>
  s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });

// News text ends up in a terminal, so escape sequences and invisible
// direction-changing characters must never get through.
export const clean = (s) =>
  String(s ?? '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[‪-‮⁦-⁩‎‏]/g, '')
    .replace(/[\x00-\x1f\x7f-\x9f\s]+/g, ' ')
    .trim();

export const htmlToText = (html) =>
  clean(decodeEntities(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')));

const charWidth = (ch) => (/\p{Extended_Pictographic}/u.test(ch) ? 2 : /\p{Mark}|‍|️/u.test(ch) ? 0 : 1);
export const width = (s) => [...s].reduce((n, ch) => n + charWidth(ch), 0);

export function fit(s, max) {
  if (width(s) <= max) return s;
  let out = '';
  let used = 0;
  for (const ch of s) {
    if (used + charWidth(ch) > max - 1) break;
    out += ch;
    used += charWidth(ch);
  }
  return `${out.trimEnd()}…`;
}

export function wrap(s, max, maxLines) {
  const lines = [''];
  for (const word of s.split(' ')) {
    const last = lines[lines.length - 1];
    const joined = last ? `${last} ${word}` : word;
    if (width(joined) <= max) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  const shown = lines.filter(Boolean).slice(0, maxLines).map((l) => fit(l, max));
  if (lines.filter(Boolean).length > maxLines) shown.push(fit(`${shown.pop()}…`, max));
  return shown;
}
