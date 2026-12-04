// A small OPML reader (no DOMParser in Node): a forward scan over the <outline> tags inside <body>.
// An outline with an xmlUrl is a feed; one without is a folder, and nested folders count under the nearest one.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()];
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
});

// One forward pass: names are runs up to space, `=` or `/`; only quoted values count.
function attrsOf(s) {
  const out = {};
  const n = s.length;
  for (let i = 0; i < n;) {
    if (/[\s\/]/.test(s[i])) { i++; continue; }
    const from = i;
    while (i < n && !/[\s=\/]/.test(s[i])) i++;
    const name = s.slice(from, i).toLowerCase();
    while (i < n && /\s/.test(s[i])) i++;
    if (s[i] !== '=') continue;
    i++;
    while (i < n && /\s/.test(s[i])) i++;
    const q = s[i];
    if (q !== '"' && q !== "'") continue;
    const e = s.indexOf(q, i + 1);
    if (e < 0) break;
    out[name] = decode(s.slice(i + 1, e)).trim();
    i = e + 1;
  }
  return out;
}

/** → [{folder: string|null, title, url}] in file order. */
export function parseOpml(text) {
  const src = String(text ?? '');
  const from = src.search(/<body[\s>]/i);
  if (from < 0) return [];
  const end = src.toLowerCase().indexOf('</body>', from);
  const s = src.slice(from, end < 0 ? src.length : end);
  const out = [];
  const stack = []; // the folder name in force inside each open outline
  const folder = () => (stack.length ? stack[stack.length - 1] : null);
  for (let i = 0; (i = s.indexOf('<', i)) >= 0;) {
    const skip = s.startsWith('<!--', i) ? '-->' : s.startsWith('<![CDATA[', i) ? ']]>' : '';
    if (skip) { const e = s.indexOf(skip, i + 4); if (e < 0) break; i = e + 3; continue; }
    if (/^<\/outline[\s>]/i.test(s.slice(i, i + 10))) {
      const e = s.indexOf('>', i);
      if (e < 0) break;
      stack.pop();
      i = e + 1;
      continue;
    }
    if (!/^<outline[\s\/>]/i.test(s.slice(i, i + 10))) { i++; continue; }
    // The tag ends at the first `>` outside quotes; none means the rest of the file is cut off.
    let q = '', j = i + 8;
    for (; j < s.length; j++) {
      const c = s[j];
      if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break;
    }
    if (j >= s.length) break;
    const inner = s.slice(i + 8, j);
    const a = attrsOf(inner);
    const selfClosed = inner.trimEnd().endsWith('/');
    i = j + 1;
    if (a.xmlurl) {
      out.push({ folder: folder(), title: a.title || a.text || '', url: a.xmlurl });
      if (!selfClosed) stack.push(folder());
    } else if (!selfClosed) stack.push(a.text || a.title || folder());
  }
  return out;
}

/** → [{name, count}] for each folder with feeds, in first-seen order. */
export function foldersOf(entries) {
  const map = new Map();
  for (const e of entries) if (e.folder) map.set(e.folder, (map.get(e.folder) || 0) + 1);
  return [...map].map(([name, count]) => ({ name, count }));
}
