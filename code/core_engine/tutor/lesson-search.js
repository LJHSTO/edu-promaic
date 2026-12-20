// Course-local BM25. One narration segment is one document, so every
// citation resolves to a playable clip. No student text enters the index.
function terms(text) {
  const key = text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const pairs = new Map();
  for (let i = 1; i < key.length; i++) {
    const term = key.slice(i - 1, i + 1);
    pairs.set(term, (pairs.get(term) ?? 0) + 1);
  }
  return pairs;
}

function segments(pages) {
  return pages.flatMap(({ tracks, point, title, kind }, page) => (tracks ?? []).map(({ text, file }, i) => {
    const content = title + ' ' + text;
    const source = { id: [point, kind, i + 1].join('/'), page, title, text, audio: file, point };
    const pairs = terms(content);
    return { pairs, length: [...pairs.values()].reduce((sum, n) => sum + n, 0), source };
  }));
}

function rank(docs, query) {
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length;
  const weights = [...terms(query).keys()].map(term => {
    const n = docs.filter(doc => doc.pairs.has(term)).length;
    return [term, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))];
  });
  return docs.map(doc => {
    const norm = 1.2 * (0.25 + 0.75 * doc.length / average);
    const score = weights.reduce((sum, [term, weight]) => {
      const tf = doc.pairs.get(term) ?? 0;
      return sum + weight * (tf * 2.2 / (tf + norm));
    }, 0);
    return { ...doc.source, score: Number(score.toFixed(3)) };
  }).sort((a, b) => b.score - a.score);
}

export function findClips(unit, pages, focus) {
  const index = ['point', 'gap', 'transfer'].indexOf(focus);
  const topic = unit.patterns[index] ?? unit.discussion;
  const query = topic + ' ' + unit.concepts[index].join(' ');
  const ranked = rank(segments(pages), query);
  if (!ranked.length) throw new Error('no-content');
  return ranked.slice(0, 3);
}

export function chooseOpener(pages, source, format) {
  if (format === 'citation') return source.page;
  const index = pages.findIndex(page => page.point === source.point && page.kind === format);
  if (index < 0) throw new Error('scope');
  return index;
}
