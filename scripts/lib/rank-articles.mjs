export function canonical(raw) {
  const url = new URL(raw);
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_.*|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
  return url.href;
}

export function merge(previous, incoming, now) {
  const map = new Map();
  for (const a of [...previous, ...incoming]) {
    let key;
    try {
      key = canonical(a.url);
    } catch {
      continue;
    }
    const old = map.get(key);
    const primary = old && (
      a.feedId === "digest-0" ||
      (a.feedId === "tbrf-yamadashy-aggregate" && old.feedId !== "tbrf-yamadashy-aggregate")
    ) ? old : a;
    map.set(key, {
      ...primary,
      id: old?.id ?? a.id,
      canonicalUrl: key,
      firstSeenAt: old?.firstSeenAt ?? a.firstSeenAt ?? now,
      publishedAt: primary.publishedAt || old?.publishedAt || a.publishedAt,
      sourceRefs: [
        ...new Set([
          ...(old?.sourceRefs || []),
          ...(a.sourceRefs || []),
          a.sourceName,
        ]),
      ],
      bookmarks: a.bookmarks ?? old?.bookmarks ?? null,
    });
  }
  const sorted = [...map.values()].sort(
    (a, b) =>
      Date.parse(b.publishedAt || b.firstSeenAt) -
      Date.parse(a.publishedAt || a.firstSeenAt),
  );
  const counts = new Map();
  const reserve = sorted.filter((a) => {
    const count = counts.get(a.feedId) || 0;
    counts.set(a.feedId, count + 1);
    return count < 7;
  });
  const keep = new Set([...reserve, ...sorted].slice(0, 500));
  for (const a of sorted) if (keep.size < 500) keep.add(a);
  return sorted.filter((a) => keep.has(a));
}

export function rank(a, end) {
  const title = a.title.normalize("NFKC");
  const tags = Object.entries({
    AI: /\bAI\b|生成AI|人工知能|LLM|Claude|GPT|Gemini|推論|機械学習/i,
    OSS: /github|OSS|オープンソース/i,
    開発: /開発|コード|実装|プログラミング|API|単体テスト|テスト自動化|設計|MCP/i,
    基盤: /AWS|Cloudflare|Docker|クラウド|ネットワーク|Linux/i,
    安全: /セキュリティ|脆弱性|OAuth|多要素認証/i,
  })
    .filter(([, re]) => re.test(title))
    .map(([k]) => k);
  const fresh = Math.max(
    0,
    1 - (end - Date.parse(a.publishedAt || a.firstSeenAt)) / 129600000,
  );
  const official = [
    "oai-openai",
    "oai-google-ai",
    "oai-huggingface",
    "oai-github-blog",
    "oai-langchain",
  ].includes(a.feedId);
  const popularity =
    a.bookmarks == null
      ? null
      : Math.min(1, Math.log1p(a.bookmarks) / Math.log(301));
  const score =
    25 * fresh + 30 * Math.min(1, tags.length * 0.7) + (official ? 15 : 6);
  const rankScore = Math.round(
    popularity == null ? (score * 100) / 70 : score + 30 * popularity,
  );
  return {
    ...a,
    rankScore,
    rankReasons: [
      ...tags,
      official ? "公式" : "",
      a.topic,
      popularity == null ? "" : "はてブ " + a.bookmarks + "件",
    ].filter(Boolean),
  };
}

export function select(articles, end, limit) {
  const ranked = articles
    .filter((a) => {
      const t = Date.parse(a.publishedAt || a.firstSeenAt);
      return t <= end && t > end - 129600000 && a.feedId !== "engineers-digest";
    })
    .map((a) => rank(a, end))
    .sort((a, b) => b.rankScore - a.rankScore || a.id.localeCompare(b.id));
  const result = [],
    counts = new Map(),
    topics = new Map();
  for (const a of ranked) {
    if (
      ["総合", "端末", "ゲーム", "ビジネス"].includes(a.topic) &&
      a.rankReasons.every((r) => r === a.topic)
    )
      continue;
    const key = a.title
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s\p{P}]/gu, "");
    if (topics.has(key)) {
      topics.get(key).related.push(a);
      continue;
    }
    const domain = new URL(a.url).hostname;
    if (result.length >= limit || counts.get(domain) >= 2) continue;
    counts.set(domain, (counts.get(domain) || 0) + 1);
    a.related = [];
    topics.set(key, a);
    result.push(a);
  }
  return result;
}
