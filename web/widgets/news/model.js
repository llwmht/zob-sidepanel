// The News widget's pure model: the feeds' settings, the merged rows and the small display helpers.
export const MAX_FEEDS = 40;

// A feed link can carry a token: show its host, else the start of the text before any ? or #, never the query.
export function hostOf(url) {
  const s = String(url || '').trim();
  try { return new URL(s).hostname || s.split(/[?#]/)[0].slice(0, 40); } catch { return s.split(/[?#]/)[0].slice(0, 40); }
}

// settings.feeds is an array (the editor's list) or text, one link per comma or line.
export function feedsOf(settings) {
  const f = settings && settings.feeds;
  const list = Array.isArray(f) ? f : String(f || '').split(/[,\n]/);
  return [...new Set(list.map((x) => String(x).trim()).filter(Boolean))].slice(0, MAX_FEEDS);
}

export function merge(rows, feeds, now, maxAgeDays) {
  const items = [], notes = [], fetched = [], seen = new Set();
  const cutoff = now - (maxAgeDays > 0 ? maxAgeDays : 7) * 864e5;
  let loading = false, firstError = null;
  (rows || []).forEach((r, i) => {
    const feed = feeds[i] || '';
    if (!r) return;
    if (r.loading) { loading = true; return; }
    const source = r.title || hostOf(feed);
    if (r.error) { notes.push(`${hostOf(feed)}: ${r.error}`); firstError = firstError || r.error; }
    if (r.fetchedAt != null) fetched.push(r.fetchedAt);
    for (const it of r.items || []) {
      if (it.published != null && it.published < cutoff) continue;
      const key = it.link || `${feed}#${it.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ ...it, feed, source });
    }
  });
  items.sort((a, b) => (b.published || 0) - (a.published || 0)); // undated last
  const ageMin = fetched.length ? Math.floor((now - Math.min(...fetched)) / 60000) : 0;
  return { items, notes, loading, error: items.length || loading ? null : firstError, ageMin: ageMin > 60 ? ageMin : null };
}

export const isNew = (item, lastSeen) => item.published > lastSeen;

export function age(ms, now) {
  const min = Math.max(0, Math.floor((now - ms) / 60000));
  return min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
}

export function colorOf(source) {
  let h = 0;
  for (const c of String(source)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}
