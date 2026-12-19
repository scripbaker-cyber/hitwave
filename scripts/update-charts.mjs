// HitWave daily chart updater.
// Runs in GitHub Actions every day. Uses the official YouTube Data API v3 to find
// the most viral music videos worldwide and per Indian language, and writes charts.json.
// Needs one secret: YT_API_KEY (a free YouTube Data API key).
import { writeFile, readFile } from "node:fs/promises";

const KEY = process.env.YT_API_KEY;
if (!KEY) { console.error("Missing YT_API_KEY secret"); process.exit(1); }
const API = "https://www.googleapis.com/youtube/v3/";
const PER_CHART = 20;
const DAYS_BACK = 30; // a regional song counts as "viral" if released in the last 30 days

async function yt(path, params) {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries({ ...params, key: KEY })) url.searchParams.set(k, v);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${path} ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

// --- language detection from script and keywords -------------------------
const SCRIPTS = { tamil: /[\u0B80-\u0BFF]/, telugu: /[\u0C00-\u0C7F]/, kannada: /[\u0C80-\u0CFF]/, malayalam: /[\u0D00-\u0D7F]/, hindi: /[\u0900-\u097F]/ };
const WORDS = {
  tamil: /\btamil\b|kollywood|think music|sony music south.*tamil|saregama tamil|anirudh|sai abhyankkar|hiphop tamizha/i,
  telugu: /\btelugu\b|tollywood|aditya music|mango music|lahari music.*telugu|t-series telugu|thaman|dsp\b/i,
  kannada: /\bkannada\b|sandalwood|anand audio|a2 music|lahari music(?!.*telugu)|ajaneesh|arjun janya/i,
  malayalam: /\bmalayalam\b|mollywood|muzik247|goodwill entertainments|manorama music|think music.*malayalam|jakes bejoy|sushin shyam/i,
  hindi: /\bhindi\b|bollywood|t-series(?! (telugu|tamil|kannada|malayalam))|zee music company|tips official|sony music india|saregama music|yrf\b|arijit/i,
};
function langOf(v) {
  const text = `${v.snippet.title} ${v.snippet.channelTitle} ${(v.snippet.tags || []).join(" ")}`;
  for (const [lang, re] of Object.entries(SCRIPTS)) if (re.test(v.snippet.title)) return lang;
  for (const lang of ["tamil", "telugu", "kannada", "malayalam", "hindi"]) if (WORDS[lang].test(text)) return lang;
  return null;
}

// --- cleaning --------------------------------------------------------------
const NOISE = /\((official|full|lyric(al)?|video|audio|music video|4k|8k|hd)[^)]*\)|\[(official|full|lyric(al)?|video|audio|4k|8k|hd)[^\]]*\]|official (music )?video|lyric(al)? video|full video song|video song|full song|\b4k\b|\b8k\b|#\S+|\blyric(al)?s?\b|\((tamil|telugu|kannada|malayalam|hindi)\)/gi;
function clean(v) {
  let raw = v.snippet.title.replace(NOISE, " ");
  const parts = raw.split(/\s[|｜]\s|\s[-–—]\s/).map(s => s.trim()).filter(Boolean);
  let title = parts[0] || v.snippet.title, artist = v.snippet.channelTitle.replace(/\s*-\s*Topic$/, "").replace(/VEVO$/, "");
  // "Artist - Song" style (common for international releases)
  if (parts.length >= 2 && / - /.test(v.snippet.title) && !/[|｜]/.test(v.snippet.title)) { artist = parts[0]; title = parts[1]; }
  title = title.replace(/\s{2,}/g, " ").replace(/^["'“]|["'”]$/g, "").trim();
  if (title.length > 70) title = title.slice(0, 67).trim() + "…";
  const film = parts.slice(1).find(p => /movie|film|from\s/i.test(p))?.replace(/movie|film|from/gi, "").replace(/["“”]/g, "").trim() || "";
  return { id: v.id, t: title, a: artist, f: film, views: +v.statistics?.viewCount || 0, pub: v.snippet.publishedAt };
}
const secs = iso => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "") || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
const NOT_SONGS = /jukebox|non ?stop|mashup|back to back|all songs|playlist|\bteaser\b|\btrailer\b|\bpromo\b|\bglimpse\b|\binterview\b|\bshorts?\b|\bad\b|advert/i;
const NOT_LABELS = /^(spotify|jiosaavn|gaana|amazon|apple music|wynk|youtube music|hungama)/i;
const playable = v => v.status?.embeddable !== false && secs(v.contentDetails?.duration) >= 90 && secs(v.contentDetails?.duration) <= 600
  && !NOT_SONGS.test(v.snippet.title) && !NOT_LABELS.test(v.snippet.channelTitle);
// regional songs must have real traction, so random uploads don't make the chart
const MIN_VIEWS = 50000;
const BHOJPURI = /bhojpuri|shilpi raj|khesari|pawan singh|neelkamal|bhojpuriya/i;
// how fast it's growing: views per day since release
const velocity = v => (+v.statistics?.viewCount || 0) / Math.max(1, (Date.now() - Date.parse(v.snippet.publishedAt)) / 86400000);

async function details(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await yt("videos", { part: "snippet,statistics,contentDetails,status", id: ids.slice(i, i + 50).join(",") });
    out.push(...r.items);
  }
  return out;
}
async function trending(region) {
  try { return (await yt("videos", { part: "snippet,statistics,contentDetails,status", chart: "mostPopular", videoCategoryId: "10", regionCode: region, maxResults: "50" })).items; }
  catch (e) { console.warn("trending", region, e.message); return []; }
}
async function search(q, lang) {
  const after = new Date(Date.now() - DAYS_BACK * 86400000).toISOString();
  try {
    const r = await yt("search", { part: "snippet", type: "video", videoCategoryId: "10", regionCode: "IN", relevanceLanguage: lang, q, publishedAfter: after, order: "viewCount", maxResults: "40" });
    return r.items.map(i => i.id.videoId);
  } catch (e) { console.warn("search", q, e.message); return []; }
}

// --- build -----------------------------------------------------------------
const charts = {};
// Global: songs trending across many countries, ranked by how many charts they're on and how high.
const REGIONS = ["US", "GB", "CA", "AU", "IN", "BR", "MX", "ES", "DE", "FR", "KR", "JP", "PH", "ID", "NG", "ZA", "AE"];
const score = new Map(), byId = new Map();
for (const region of REGIONS) {
  (await trending(region)).filter(playable).forEach((v, rank) => {
    byId.set(v.id, v);
    score.set(v.id, (score.get(v.id) || 0) + (50 - rank));
  });
}
charts.global = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, PER_CHART).map(([id]) => clean(byId.get(id)));

// Regional: India's trending music chart + the fastest-growing new songs per language.
const QUERIES = {
  tamil: [["tamil song", "tamil movie song"], "ta"], telugu: [["telugu song", "telugu movie song"], "te"],
  malayalam: [["malayalam song", "malayalam movie song"], "ml"], kannada: [["kannada song", "kannada movie song"], "kn"],
  hindi: [["hindi song", "bollywood song"], "hi"],
};
const india = (await trending("IN")).filter(playable);
for (const [lang, [qs, code]] of Object.entries(QUERIES)) {
  const ids = [...new Set((await Promise.all(qs.map(q => search(q, code)))).flat())];
  const pool = new Map();
  for (const v of await details(ids)) {
    if (!playable(v) || langOf(v) !== lang || (+v.statistics?.viewCount || 0) < MIN_VIEWS) continue;
    if (lang === "hindi" && BHOJPURI.test(v.snippet.title + " " + v.snippet.channelTitle)) continue;
    pool.set(v.id, v);
  }
  for (const v of india) if (langOf(v) === lang) pool.set(v.id, v);
  charts[lang] = [...pool.values()].sort((a, b) => velocity(b) - velocity(a)).slice(0, PER_CHART).map(clean);
}

// Mark songs that are new today or have moved up.
let previous = {};
try { previous = JSON.parse(await readFile("charts.json", "utf8")).charts || {}; } catch {}
for (const [k, list] of Object.entries(charts)) {
  const before = (previous[k] || []).map(s => s.id);
  list.forEach((s, i) => { const j = before.indexOf(s.id); if (before.length && j === -1) s.m = "new"; else if (j > i + 2) s.m = "up"; });
  // keep yesterday's list if today's search failed
  if (!list.length && previous[k]?.length) charts[k] = previous[k];
}

await writeFile("charts.json", JSON.stringify({ updated: new Date().toISOString(), charts }, null, 1));
console.log(Object.entries(charts).map(([k, v]) => `${k}: ${v.length} songs, #1 ${v[0]?.t || "-"}`).join("\n"));
