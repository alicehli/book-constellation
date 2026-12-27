/** TF-IDF connection engine, used when NEXT_PUBLIC_ANALYSIS_MODE is not "claude". */

import { stemmer as porterStem } from "stemmer";
import type { AnalyzerEdge, BookThemes } from "./analyzer";

// ─── Config ──────────────────────────────────────────────────────────────────

const MIN_SCORE_THRESHOLD = 0.12;
const DESC_FLOOR = 0.05;
// Floor for IDF weights: log(N/(1+df)) is ≤ 0 for tokens in ≥ N-1 books, so without a
// floor a 2–3 book library could never connect. Only affects near-universal tokens.
const MIN_IDF = 0.1;

const EDGE_CAP_HIGH = 5;
const EDGE_CAP_MID  = 2;
const EDGE_CAP_LOW  = 1;

const WEIGHTS_LOCAL = {
  tfidfCat:   1.0,
  tfidfDesc:  0.7,
  tfidfShelf: 0.5,
  rating:     0.15,
};

export const MAX_SCORE_LOCAL = 2.35; // 1.0 + 0.7 + 0.5 + 0.15

// Stop words for description tokenisation
const DESC_STOP_WORDS = new Set([
  "a","an","the","and","or","but","in","on","at","to","for","of","with",
  "by","from","is","was","are","were","be","been","have","has","had",
  "do","does","did","will","would","could","should","may","might",
  "this","that","these","those","it","its","as","not","no",
  "he","she","they","we","i","you","his","her","their","our","my",
  "who","what","when","where","how","all","about","into","through",
  "also","both","which","more","such","if","there","so","then","them",
  "him","than","one","two","can","said","new","just","like","very",
]);

// Stop words for category token extraction
const CAT_STOP_WORDS = new Set([
  "fiction","nonfiction","non","general","the","a","an","and","or",
  "&","of","in","at","to","for","with","by","from","s","de",
  "literature","literatures",
  "biography","autobiography",
]);

const SUBJECT_NOISE = [
  "bestsell","award","york","times","finalist","recount",
  "nonfiction","publisher","originally","edition","revised","printed",
];

function isCleanSubject(s: string): boolean {
  const lower = s.toLowerCase();
  return s.length <= 40 && !SUBJECT_NOISE.some((n) => lower.includes(n));
}

const GEO_TEMPORAL_DAMPEN_MULTIPLIER = 0.3;
const GEO_TEMPORAL_TOKENS = new Set([
  "china","japan","korea","vietnam","india","pakistan","bangladesh",
  "afghanistan","iran","iraq","rwanda","cambodia","russia","soviet",
  "germany","france","spain","italy","england","britain","ireland",
  "poland","ukraine","israel","egypt","africa","america","mexico",
  "brazil","turkey","greece","sweden","norway","denmark","syria",
  "nigeria","kenya","ethiopia","burma","myanmar","colombia","argentina",
  "berlin","paris","london","tokyo","beijing","shanghai","moscow",
  "jerusalem","auschwitz","saigon","hiroshima","nagasaki","baghdad",
  "kabul","tehran","cairo","istanbul","dublin","warsaw","kyiv",
  "war","wwii","holocaust","colonial","postcolonial","gulag","apartheid",
  "revolution","occupation","resistance",
  "medieval","victorian","ancient","wartime","postwar","century",
  "historical","memoir",
]);

// ─── Stemmer ─────────────────────────────────────────────────────────────────

function stem(word: string): string {
  return word.length <= 4 ? word : porterStem(word);
}

// ─── Tokenisers ──────────────────────────────────────────────────────────────

const DESC_PROMO_PATTERNS = [
  "bestselling", "bestseller", "best-selling", "best seller",
  "award-winning", "award winning", "prize-winning",
  "critically acclaimed", "critical acclaim",
  "tour de force", "must-read", "must read", "page-turner", "page turner",
  "magnum opus", "chef-d'oeuvre",
  "kirkus", "publishers weekly", "library journal", "booklist",
  "bookpage", "school library journal",
  "new york times", "washington post", "the guardian", "the atlantic",
  "new yorker", "entertainment weekly", "people magazine",
  "npr books", "time magazine",
  "national book award", "pulitzer prize", "booker prize",
  "man booker", "costa award", "women's prize",
  "oprah's book club", "reese's book club",
];

function stripPromoSentences(text: string): string {
  return text
    .split(/[.!?]+\s+/)
    .filter((sentence) => {
      const lower = sentence.toLowerCase();
      return !DESC_PROMO_PATTERNS.some((p) => lower.includes(p));
    })
    .join(" ");
}

export function tokeniseDescription(text: string): string[] {
  if (!text) return [];
  return stripPromoSentences(text)
    .toLowerCase()
    .replace(/\b\d{4}s?\b/g, " ")
    .replace(/\b\d{1,2}(st|nd|rd|th)[\s-]+centur\w*/gi, " ")
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2 && !DESC_STOP_WORDS.has(w))
    .map(stem);
}

export function tokeniseCategories(subjects: string[]): string[] {
  const tokens: string[] = [];
  for (const s of subjects.filter(isCleanSubject)) {
    const parts = s
      .toLowerCase()
      .split(/[\s/,&()\-.:'"+]+/)
      .map((w) => w.replace(/[^a-z0-9]/g, ""))
      .filter((w) =>
        w.length > 2 &&
        w.length <= 15 &&
        !CAT_STOP_WORDS.has(w) &&
        !/^\d/.test(w)
      );
    tokens.push(...parts);
  }
  return [...new Set(tokens)];
}

// ─── Math primitives ─────────────────────────────────────────────────────────

/** Sparse vector: token indices ascending, with matching weights and precomputed norm */
interface SparseVec {
  idx: Int32Array;
  val: Float64Array;
  norm: number;
}

function cosineSimilarity(a: SparseVec, b: SparseVec): number {
  if (a.norm === 0 || b.norm === 0) return 0;
  let dot = 0;
  for (let i = 0, j = 0; i < a.idx.length && j < b.idx.length; ) {
    if (a.idx[i] === b.idx[j]) dot += a.val[i++] * b.val[j++];
    else if (a.idx[i] < b.idx[j]) i++;
    else j++;
  }
  return dot / (a.norm * b.norm);
}

// ─── TF-IDF ──────────────────────────────────────────────────────────────────

function buildTfIdfVectors(
  themes: BookThemes[],
  getTokens: (t: BookThemes) => string[],
  dampenGeo = false,
  minIdf: number,
): SparseVec[] {
  const N = themes.length;
  const tokenLists = themes.map(getTokens);

  const vocab = new Map<string, number>();
  for (const tokens of tokenLists) {
    for (const token of tokens) {
      if (!vocab.has(token)) vocab.set(token, vocab.size);
    }
  }

  const df = new Float64Array(vocab.size);
  const indexLists = tokenLists.map((tokens) => {
    const unique = [...new Set(tokens.map((t) => vocab.get(t)!))].sort((x, y) => x - y);
    for (const i of unique) df[i]++;
    return unique;
  });

  const idf = Array.from(df, (d) => Math.max(Math.log(N / (1 + d)), minIdf));

  if (dampenGeo) {
    for (const [token, i] of vocab) {
      if (GEO_TEMPORAL_TOKENS.has(token)) idf[i] *= GEO_TEMPORAL_DAMPEN_MULTIPLIER;
    }
  }

  return indexLists.map((unique) => {
    const val = Float64Array.from(unique, (i) => idf[i]);
    let sq = 0;
    for (const v of val) sq += v * v;
    return { idx: Int32Array.from(unique), val, norm: Math.sqrt(sq) };
  });
}

// ─── Edges ───────────────────────────────────────────────────────────────────

/** Cosine similarity on subjects, descriptions and shelf tokens, capped per book and score tier */
export function buildLocalEdges(themes: BookThemes[]): AnalyzerEdge[] {
  const W = WEIGHTS_LOCAL;
  const maxScore = MAX_SCORE_LOCAL;

  const catVecs   = buildTfIdfVectors(themes, (t) => t.categoryTokens,    true,  MIN_IDF);
  const descVecs  = buildTfIdfVectors(themes, (t) => t.descriptionTokens, false, MIN_IDF);
  const shelfVecs = buildTfIdfVectors(themes, (t) => t.shelfTokens,       false, MIN_IDF);

  const candidates: AnalyzerEdge[] = [];
  const n = themes.length;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = themes[i];
      const b = themes[j];

      const tfidfCat   = cosineSimilarity(catVecs[i],   catVecs[j]);
      const tfidfDesc  = cosineSimilarity(descVecs[i],  descVecs[j]);
      const tfidfShelf = cosineSimilarity(shelfVecs[i], shelfVecs[j]);

      const ratingScore = (a.rating > 0 && b.rating > 0)
        ? Math.sqrt(a.rating * b.rating) / 5
        : 0;
      const ratingBoost = (tfidfCat >= 0.12 && tfidfDesc >= 0.08)
        ? ratingScore * W.rating
        : 0;

      const score =
        tfidfCat   * W.tfidfCat   +
        tfidfDesc  * W.tfidfDesc  +
        tfidfShelf * W.tfidfShelf +
        ratingBoost;

      const hasDesc = a.descriptionTokens.length > 0 && b.descriptionTokens.length > 0;
      if (hasDesc && tfidfDesc < DESC_FLOOR && tfidfShelf < 0.3) continue;

      if (score < MIN_SCORE_THRESHOLD) continue;

      const sharedThemes: string[] = [];
      const sharedCatTokens   = a.categoryTokens.filter((t) => b.categoryTokens.includes(t));
      const sharedShelfTokens = a.shelfTokens.filter((t) => b.shelfTokens.includes(t));
      if (sharedCatTokens.length > 0) {
        sharedThemes.push(...sharedCatTokens.slice(0, 3));
      } else if (sharedShelfTokens.length > 0) {
        sharedThemes.push(...sharedShelfTokens.slice(0, 3));
      } else if (tfidfCat >= 0.15) {
        sharedThemes.push("similar themes");
      } else if (ratingBoost > 0) {
        sharedThemes.push("both highly rated");
      } else {
        sharedThemes.push("weak match");
      }

      candidates.push({
        source: a.bookId,
        target: b.bookId,
        score,
        breakdown: {
          tfidfCat,
          tfidfDesc,
          tfidfShelf,
          tfidfEnriched: 0,
          rating: ratingBoost,
        },
        sharedThemes,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const TIER_HIGH = maxScore * 0.30;
  const TIER_MID  = maxScore * 0.20;

  type TierCounts = { high: number; mid: number; low: number };
  const tierCount = new Map<string, TierCounts>();
  const nodeTier = (id: string): TierCounts => {
    if (!tierCount.has(id)) tierCount.set(id, { high: 0, mid: 0, low: 0 });
    return tierCount.get(id)!;
  };

  const finalEdges: AnalyzerEdge[] = [];

  for (const c of candidates) {
    const src = nodeTier(c.source);
    const tgt = nodeTier(c.target);

    let band: keyof TierCounts;
    let cap: number;
    if (c.score > TIER_HIGH) {
      band = "high"; cap = EDGE_CAP_HIGH;
    } else if (c.score > TIER_MID) {
      band = "mid"; cap = EDGE_CAP_MID;
    } else {
      band = "low"; cap = EDGE_CAP_LOW;
    }

    if (src[band] >= cap || tgt[band] >= cap) continue;

    src[band]++;
    tgt[band]++;

    finalEdges.push(c);
  }

  return finalEdges;
}
