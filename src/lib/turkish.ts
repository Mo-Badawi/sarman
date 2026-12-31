/**
 * Turkish language utilities: case-folding, answer checking, vowel harmony
 * and a small rule-based morphology engine used by the grammar lab.
 */

export const VOWELS = "aeıioöuü";
const FRONT = "eiöü";
const HARD = "çfhkpsşt"; // "fıstıkçı şahap" consonants

export const lowerTr = (s: string) => s.toLocaleLowerCase("tr-TR");
export const upperTr = (s: string) => s.toLocaleUpperCase("tr-TR");

/** Normalise for answer comparison: Turkish lower-case, no punctuation. */
export function normalize(s: string): string {
  return lowerTr(s)
    .replace(/[’'`´]/g, "")
    .replace(/[.,!?;:"“”«»()\-–—…¿¡]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Remove Turkish-specific diacritics (used to detect "almost right"). */
export function fold(s: string): string {
  return s
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u");
}

export type CheckResult = { verdict: "correct" | "accent" | "wrong"; matched?: string };

/**
 * Compare a typed answer with the accepted answers.
 * "accent" = right word, but Turkish letters (ş, ı, ğ…) were missing — we accept
 * it but tell the learner which letters matter.
 */
export function checkTyped(input: string, accepted: string[]): CheckResult {
  const n = normalize(input);
  if (!n) return { verdict: "wrong" };
  for (const a of accepted) if (normalize(a) === n) return { verdict: "correct", matched: a };
  for (const a of accepted) if (fold(normalize(a)) === fold(n)) return { verdict: "accent", matched: a };
  return { verdict: "wrong" };
}

/** Levenshtein similarity in [0,1] — used to compare speech-recognition transcripts. */
export function similarity(a: string, b: string): number {
  const s = normalize(a);
  const t = normalize(b);
  if (!s.length && !t.length) return 1;
  const dp = Array.from({ length: s.length + 1 }, (_, i) => [i, ...Array(t.length).fill(0)]);
  for (let j = 1; j <= t.length; j++) dp[0][j] = j;
  for (let i = 1; i <= s.length; i++)
    for (let j = 1; j <= t.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
  return 1 - dp[s.length][t.length] / Math.max(s.length, t.length);
}

/* ───────────────────────── Vowel harmony ───────────────────────── */

export function lastVowel(word: string): string | null {
  const w = lowerTr(word);
  for (let i = w.length - 1; i >= 0; i--) if (VOWELS.includes(w[i])) return w[i];
  return null;
}

export const endsWithVowel = (w: string) => VOWELS.includes(lowerTr(w).slice(-1));
export const endsWithHard = (w: string) => HARD.includes(lowerTr(w).slice(-1));

/** 2-way harmony: e / a */
export function harmony2(word: string): "e" | "a" {
  const v = lastVowel(word);
  return v && FRONT.includes(v) ? "e" : "a";
}

/** 4-way harmony: i / ı / u / ü */
export function harmony4(word: string): "i" | "ı" | "u" | "ü" {
  switch (lastVowel(word)) {
    case "e":
    case "i":
      return "i";
    case "ö":
    case "ü":
      return "ü";
    case "o":
    case "u":
      return "u";
    default:
      return "ı";
  }
}

export interface Piece {
  t: string;
  role: "root" | "suffix" | "buffer";
}

export interface Derivation {
  pieces: Piece[];
  word: string;
  /** Short explanation keys for the UI (rendered via i18n). */
  notes: { key: string; vars?: Record<string, string> }[];
}

const join = (pieces: Piece[]) => pieces.map((p) => p.t).join("");

export function plural(word: string): Derivation {
  const s = "l" + harmony2(word) + "r";
  return {
    pieces: [{ t: word, role: "root" }, { t: s, role: "suffix" }],
    word: word + s,
    notes: [{ key: "lab.note.h2", vars: { v: lastVowel(word) ?? "?", s: harmony2(word) } }],
  };
}

export function locative(word: string): Derivation {
  const c = endsWithHard(word) ? "t" : "d";
  const s = c + harmony2(word);
  const notes: Derivation["notes"] = [{ key: "lab.note.h2", vars: { v: lastVowel(word) ?? "?", s: harmony2(word) } }];
  if (c === "t") notes.push({ key: "lab.note.hard", vars: { c: lowerTr(word).slice(-1) } });
  return { pieces: [{ t: word, role: "root" }, { t: s, role: "suffix" }], word: word + s, notes };
}

export function questionParticle(word: string): Derivation {
  const q = "m" + harmony4(word);
  return {
    pieces: [{ t: word, role: "root" }, { t: " " + q, role: "suffix" }],
    word: `${word} ${q}`,
    notes: [{ key: "lab.note.h4", vars: { v: lastVowel(word) ?? "?", s: harmony4(word) } }, { key: "lab.note.qsep" }],
  };
}

export type Person = "1s" | "2s" | "3s" | "1p" | "2p" | "3p";
export const PERSONS: Person[] = ["1s", "2s", "3s", "1p", "2p", "3p"];
export const PRONOUN: Record<Person, string> = { "1s": "ben", "2s": "sen", "3s": "o", "1p": "biz", "2p": "siz", "3p": "onlar" };

/** Personal "to be" suffix on a noun/adjective: öğrenci → öğrenciyim. */
export function toBe(word: string, p: Person): Derivation {
  const h4 = harmony4(word);
  const pieces: Piece[] = [{ t: word, role: "root" }];
  const notes: Derivation["notes"] = [];
  const needsY = endsWithVowel(word) && (p === "1s" || p === "1p");
  if (needsY) {
    pieces.push({ t: "y", role: "buffer" });
    notes.push({ key: "lab.note.buffer" });
  }
  const map: Record<Person, string> = {
    "1s": h4 + "m",
    "2s": "s" + h4 + "n",
    "3s": "",
    "1p": h4 + "z",
    "2p": "s" + h4 + "n" + h4 + "z",
    "3p": "l" + harmony2(word) + "r",
  };
  if (map[p]) pieces.push({ t: map[p], role: "suffix" });
  if (p === "3s") notes.push({ key: "lab.note.zero" });
  else if (p === "3p") notes.push({ key: "lab.note.h2", vars: { v: lastVowel(word) ?? "?", s: harmony2(word) } });
  else notes.push({ key: "lab.note.h4", vars: { v: lastVowel(word) ?? "?", s: h4 } });
  return { pieces, word: join(pieces), notes };
}

/* ───────────────────────── Present continuous ───────────────────────── */

const IRREGULAR_STEM: Record<string, string> = { git: "gid", et: "ed", ye: "yi", de: "di", tat: "tad" };

export function verbStem(infinitive: string): string | null {
  const w = lowerTr(infinitive.trim());
  if (w.endsWith("mek") || w.endsWith("mak")) return w.slice(0, -3);
  return null;
}

const CONT_ENDING: Record<Person, string> = { "1s": "um", "2s": "sun", "3s": "", "1p": "uz", "2p": "sunuz", "3p": "lar" };

/** gelmek → geliyorum; okumak → okuyorsun; beklemek → bekliyoruz; gitmek → gidiyor. */
export function presentContinuous(infinitive: string, p: Person, negative = false): Derivation | null {
  const stem = verbStem(infinitive);
  if (!stem) return null;
  const pieces: Piece[] = [];
  const notes: Derivation["notes"] = [];
  if (negative) {
    pieces.push({ t: stem, role: "root" });
    pieces.push({ t: "m" + harmony4(stem), role: "suffix" });
    notes.push({ key: "lab.note.neg", vars: { s: "m" + harmony4(stem) } });
  } else if (IRREGULAR_STEM[stem]) {
    const irr = IRREGULAR_STEM[stem];
    pieces.push({ t: irr, role: "root" });
    // ye → yi-yor, de → di-yor: the stem already ends in the high vowel.
    if (!endsWithVowel(irr)) pieces.push({ t: harmony4(irr), role: "suffix" });
    notes.push({ key: "lab.note.irregular", vars: { a: stem, b: irr } });
  } else if (endsWithVowel(stem)) {
    const trimmed = stem.slice(0, -1);
    pieces.push({ t: trimmed, role: "root" });
    pieces.push({ t: harmony4(trimmed), role: "suffix" });
    notes.push({ key: "lab.note.dropvowel", vars: { a: stem, v: stem.slice(-1) } });
  } else {
    pieces.push({ t: stem, role: "root" });
    pieces.push({ t: harmony4(stem), role: "suffix" });
    notes.push({ key: "lab.note.h4", vars: { v: lastVowel(stem) ?? "?", s: harmony4(stem) } });
  }
  pieces.push({ t: "yor", role: "suffix" });
  if (CONT_ENDING[p]) pieces.push({ t: CONT_ENDING[p], role: "suffix" });
  notes.push({ key: "lab.note.yor" });
  return { pieces, word: join(pieces), notes };
}

/** Is the given string a well-formed lower-case Turkish word (letters only)? */
export const isTurkishWord = (s: string) => /^[a-zçğıöşüâîû]+$/i.test(s.trim());

/* ═══════════════════════ A2 morphology ═══════════════════════
 * Rule-based and deliberately transparent: every step it takes is a rule a
 * learner is taught. Known exceptions are listed explicitly below.
 */

/** Loanwords whose suffixes take FRONT vowels although the last vowel is back (saat → saatler). */
const FRONT_EXCEPTIONS = new Set(["saat", "kalp", "harf", "hal", "hayal", "rol", "gol", "alkol", "petrol", "kontrol", "sembol", "meşgul", "kabul", "ihtimal", "istikbal", "mahsul"]);
/** Monosyllabic nouns that DO soften their final consonant (most one-syllable words do not). */
const SOFTEN_MONO = new Set(["renk", "uç", "dip", "kap", "tat", "yurt", "dert", "kurt", "dört"]);
/** Polysyllabic nouns ending in p/ç/k that do NOT soften (mostly Arabic loans). */
const NO_SOFTEN = new Set(["hukuk", "ahlak", "merak", "tebrik", "ittifak"]);

const syllables = (w: string) => [...lowerTr(w)].filter((c) => VOWELS.includes(c)).length;

/** Harmony that honours the loanword exceptions. */
function h2(word: string): "e" | "a" {
  return FRONT_EXCEPTIONS.has(lowerTr(word)) ? "e" : harmony2(word);
}
function h4(word: string): "i" | "ı" | "u" | "ü" {
  if (FRONT_EXCEPTIONS.has(lowerTr(word))) {
    const v = lastVowel(word);
    return v === "o" || v === "u" ? "ü" : "i";
  }
  return harmony4(word);
}

/** Does this noun soften p/ç/t/k → b/c/d/ğ before a vowel? */
export function softens(word: string): boolean {
  const w = lowerTr(word);
  if (!/[pçtk]$/.test(w)) return false;
  if (NO_SOFTEN.has(w)) return false;
  if (syllables(w) === 1) return SOFTEN_MONO.has(w);
  // Polysyllabic: p, ç, k soften; t only in a few native words.
  return !w.endsWith("t") || ["kanat", "yoğurt", "umut", "kilit", "damat", "armut"].includes(w);
}

/** kitap → kitab, ağaç → ağac, renk → reng, çocuk → çocuğ. */
export function softStem(word: string): string {
  const w = lowerTr(word);
  if (!softens(w)) return w;
  const last = w.slice(-1);
  const map: Record<string, string> = { p: "b", ç: "c", t: "d", k: w.slice(-2, -1) === "n" ? "g" : "ğ" };
  return w.slice(0, -1) + map[last];
}

type Notes = Derivation["notes"];
const softNote = (word: string, notes: Notes) => {
  if (softens(word)) notes.push({ key: "lab.note.soft", vars: { a: lowerTr(word).slice(-1), b: softStem(word).slice(-1) } });
};
const harmNote = (word: string, s: string, four: boolean, notes: Notes) => {
  if (FRONT_EXCEPTIONS.has(lowerTr(word))) notes.push({ key: "lab.note.exception", vars: { w: lowerTr(word) } });
  else notes.push({ key: four ? "lab.note.h4" : "lab.note.h2", vars: { v: lastVowel(word) ?? "?", s } });
};

/** Possessive suffix: ev → evim, evin, evi, evimiz, eviniz, evleri; araba → arabam… */
export function possessive(word: string, p: Person): Derivation {
  const w = lowerTr(word);
  const notes: Notes = [];
  const x = h4(w);
  const pieces: Piece[] = [];
  if (p === "3p") {
    const e = h2(w);
    harmNote(w, e, false, notes);
    return { pieces: [{ t: w, role: "root" }, { t: "l" + e + "r" + (e === "e" ? "i" : "ı"), role: "suffix" }], word: w + "l" + e + "r" + (e === "e" ? "i" : "ı"), notes };
  }
  if (w === "su") {
    notes.push({ key: "lab.note.su" });
    const s = { "1s": "yum", "2s": "yun", "3s": "yu", "1p": "yumuz", "2p": "yunuz" }[p];
    return { pieces: [{ t: "su", role: "root" }, { t: "y", role: "buffer" }, { t: s.slice(1), role: "suffix" }], word: "su" + s, notes };
  }
  if (endsWithVowel(w)) {
    pieces.push({ t: w, role: "root" });
    if (p === "3s") {
      pieces.push({ t: "s", role: "buffer" }, { t: x, role: "suffix" });
      notes.push({ key: "lab.note.sbuffer" });
    } else pieces.push({ t: { "1s": "m", "2s": "n", "1p": "m" + x + "z", "2p": "n" + x + "z" }[p], role: "suffix" });
  } else {
    softNote(w, notes);
    pieces.push({ t: softStem(w), role: "root" });
    pieces.push({ t: { "1s": x + "m", "2s": x + "n", "3s": x, "1p": x + "m" + x + "z", "2p": x + "n" + x + "z" }[p], role: "suffix" });
  }
  harmNote(w, x, true, notes);
  return { pieces, word: join(pieces), notes };
}

/** Case endings on a bare noun. acc -(y)I · dat -(y)A · abl -DAn · gen -(n)In */
export function nounCase(word: string, c: "acc" | "dat" | "abl" | "gen"): Derivation {
  const w = lowerTr(word);
  const notes: Notes = [];
  if (c === "abl") {
    const d = endsWithHard(w) ? "t" : "d";
    harmNote(w, h2(w), false, notes);
    if (d === "t") notes.push({ key: "lab.note.hard", vars: { c: w.slice(-1) } });
    const s = d + h2(w) + "n";
    return { pieces: [{ t: w, role: "root" }, { t: s, role: "suffix" }], word: w + s, notes };
  }
  const vowel = c === "dat" ? h2(w) : h4(w);
  const ending = vowel + (c === "gen" ? "n" : "");
  let pieces: Piece[];
  if (endsWithVowel(w)) {
    // su is irregular: suyu, suya, suyun (buffer y everywhere).
    const buf = c === "gen" && w !== "su" ? "n" : "y";
    pieces = [{ t: w, role: "root" }, { t: buf, role: "buffer" }, { t: ending, role: "suffix" }];
    notes.push({ key: w === "su" ? "lab.note.su" : buf === "n" ? "lab.note.nbuffer" : "lab.note.buffer" });
  } else {
    softNote(w, notes);
    pieces = [{ t: softStem(w), role: "root" }, { t: ending, role: "suffix" }];
  }
  harmNote(w, vowel, c !== "dat", notes);
  return { pieces, word: join(pieces), notes };
}

/* ─────────── Verbs ─────────── */

/** Verb stems ending in t that soften to d before a vowel. */
const VERB_SOFT: Record<string, string> = { git: "gid", et: "ed", tat: "tad", güt: "güd" };
/** One-syllable stems that take -Ir in the aorist instead of -Ar. */
export const AORIST_IR = new Set(["al", "bil", "bul", "dur", "gel", "gör", "kal", "ol", "öl", "san", "ver", "var", "vur"]);

const PERSON_K: Record<Person, (x: string, e: string) => string> = {
  // endings after -DI (past): -m, -n, —, -k, -nIz, -lAr
  "1s": () => "m",
  "2s": () => "n",
  "3s": () => "",
  "1p": () => "k",
  "2p": (x) => "n" + x + "z",
  "3p": (_x, e) => "l" + e + "r",
};
const PERSON_Z: Record<Person, (x: string, e: string) => string> = {
  // endings after -Iyor/-AcAk/aorist: -Im, -sIn, —, -Iz, -sInIz, -lAr
  "1s": (x) => x + "m",
  "2s": (x) => "s" + x + "n",
  "3s": () => "",
  "1p": (x) => x + "z",
  "2p": (x) => "s" + x + "n" + x + "z",
  "3p": (_x, e) => "l" + e + "r",
};

/** Simple past -DI: geldim, yaptın, gitti, okuduk; negative gelmedim. */
export function past(infinitive: string, p: Person, negative = false): Derivation | null {
  const stem = verbStem(infinitive);
  if (!stem) return null;
  const notes: Notes = [];
  const pieces: Piece[] = [{ t: stem, role: "root" }];
  let base = stem;
  if (negative) {
    const m = "m" + harmony2(stem);
    pieces.push({ t: m, role: "suffix" });
    notes.push({ key: "lab.note.neg", vars: { s: m } });
    base = stem + m;
  }
  const hard = endsWithHard(base);
  const x = harmony4(base);
  pieces.push({ t: (hard ? "t" : "d") + x, role: "suffix" });
  notes.push({ key: "lab.note.h4", vars: { v: lastVowel(base) ?? "?", s: x } });
  if (hard) notes.push({ key: "lab.note.hard", vars: { c: base.slice(-1) } });
  const end = PERSON_K[p](x, harmony2(base));
  if (end) pieces.push({ t: end, role: "suffix" });
  notes.push({ key: "lab.note.pastPerson" });
  return { pieces, word: join(pieces), notes };
}

/** Future -(y)AcAk: geleceğim, yapacaksın, okuyacak, gideceğiz; negative gelmeyeceğim. */
export function future(infinitive: string, p: Person, negative = false): Derivation | null {
  const stem = verbStem(infinitive);
  if (!stem) return null;
  const notes: Notes = [];
  const pieces: Piece[] = [];
  let base: string;
  if (negative) {
    const m = "m" + harmony2(stem);
    pieces.push({ t: stem, role: "root" }, { t: m, role: "suffix" }, { t: "y", role: "buffer" });
    notes.push({ key: "lab.note.neg", vars: { s: m } }, { key: "lab.note.buffer" });
    base = stem + m;
  } else if (stem === "ye" || stem === "de") {
    pieces.push({ t: stem[0] + "i", role: "root" }, { t: "y", role: "buffer" });
    notes.push({ key: "lab.note.irregular", vars: { a: stem, b: stem[0] + "i" } });
    base = stem;
  } else if (VERB_SOFT[stem]) {
    pieces.push({ t: VERB_SOFT[stem], role: "root" });
    notes.push({ key: "lab.note.irregular", vars: { a: stem, b: VERB_SOFT[stem] } });
    base = stem;
  } else if (endsWithVowel(stem)) {
    pieces.push({ t: stem, role: "root" }, { t: "y", role: "buffer" });
    notes.push({ key: "lab.note.buffer" });
    base = stem;
  } else {
    pieces.push({ t: stem, role: "root" });
    base = stem;
  }
  const e = harmony2(base);
  const x = e === "e" ? "i" : "ı";
  const vowelEnding = p === "1s" || p === "1p";
  pieces.push({ t: e + "c" + e + (vowelEnding ? "ğ" : "k"), role: "suffix" });
  notes.push({ key: "lab.note.h2", vars: { v: lastVowel(base) ?? "?", s: e } });
  if (vowelEnding) notes.push({ key: "lab.note.futureK" });
  const end = PERSON_Z[p](x, e);
  if (end) pieces.push({ t: end, role: "suffix" });
  return { pieces, word: join(pieces), notes };
}

/** Aorist (geniş zaman): gelirim, yaparsın, okur, gideriz; negative gelmem, gelmezsin. */
export function aorist(infinitive: string, p: Person, negative = false): Derivation | null {
  const stem = verbStem(infinitive);
  if (!stem) return null;
  const notes: Notes = [];
  const pieces: Piece[] = [];
  if (negative) {
    const e = harmony2(stem);
    const x = e === "e" ? "i" : "ı";
    pieces.push({ t: stem, role: "root" });
    const neg: Record<Person, string> = { "1s": `m${e}m`, "2s": `m${e}zs${x}n`, "3s": `m${e}z`, "1p": `m${e}y${x}z`, "2p": `m${e}zs${x}n${x}z`, "3p": `m${e}zl${e}r` };
    pieces.push({ t: neg[p], role: "suffix" });
    notes.push({ key: "lab.note.aoristNeg", vars: { s: `m${e}z` } });
    if (p === "1s" || p === "1p") notes.push({ key: "lab.note.aoristNeg1" });
    return { pieces, word: join(pieces), notes };
  }
  let base = stem;
  let r: string;
  if (endsWithVowel(stem)) {
    pieces.push({ t: stem, role: "root" });
    r = "r";
    notes.push({ key: "lab.note.aoristVowel" });
  } else if (syllables(stem) === 1 && !AORIST_IR.has(stem)) {
    base = VERB_SOFT[stem] ?? stem;
    pieces.push({ t: base, role: "root" });
    if (VERB_SOFT[stem]) notes.push({ key: "lab.note.irregular", vars: { a: stem, b: base } });
    r = harmony2(stem) + "r";
    notes.push({ key: "lab.note.aoristMono", vars: { s: r } });
  } else {
    pieces.push({ t: stem, role: "root" });
    r = harmony4(stem) + "r";
    notes.push({ key: AORIST_IR.has(stem) ? "lab.note.aorist13" : "lab.note.aoristPoly", vars: { s: r } });
  }
  pieces.push({ t: r, role: "suffix" });
  const full = base + r;
  const end = PERSON_Z[p](harmony4(full), harmony2(full));
  if (end) pieces.push({ t: end, role: "suffix" });
  return { pieces, word: join(pieces), notes };
}

/* ───────────────────────── Speech-recognition scoring ───────────────────────── */

const ONES = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const TENS = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];

/** 0–999 999 → Turkish words ("1923" → "bin dokuz yüz yirmi üç"). */
export function numberToTr(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n > 999_999 || !Number.isInteger(n)) return String(n);
  if (n === 0) return "sıfır";
  const under1000 = (x: number) => {
    const h = Math.floor(x / 100);
    const rest = x % 100;
    return [h === 0 ? "" : h === 1 ? "yüz" : `${ONES[h]} yüz`, TENS[Math.floor(rest / 10)], ONES[rest % 10]].filter(Boolean).join(" ");
  };
  const th = Math.floor(n / 1000);
  const rest = n % 1000;
  return [th === 0 ? "" : th === 1 ? "bin" : `${under1000(th)} bin`, under1000(rest)].filter(Boolean).join(" ");
}

/** Normalise a transcript: Turkish lower-case, digits spelled out ("3." → "üç", "2'de" → "ikide"). */
export function normalizeSpoken(s: string): string {
  return normalize(
    s
      .replace(/(\d+)[.,](\d+)/g, "$1 virgül $2")
      .replace(/(\d+)\.(?=\s|$)/g, "$1")
      .replace(/(\d+)['’]?/g, (_, d: string) => ` ${numberToTr(Number(d))}`),
  );
}

export type SpokenWord = { word: string; ok: boolean };

/**
 * How well a recognised transcript matches the target sentence.
 * - digits are spelled out, punctuation and case ignored
 * - each target word counts as heard if a transcript word is close to it (small slips allowed,
 *   missing ş/ı/ğ marks forgiven), so one misheard word doesn't sink a long sentence
 * - the score blends word coverage with whole-sentence similarity
 */
export function speechMatch(heard: string, target: string): { score: number; words: SpokenWord[] } {
  const h = normalizeSpoken(heard);
  // Keep the original spelling (capitals, punctuation) for display; compare the normalised form.
  const tWords = target.split(/\s+/).filter((w) => normalize(w));
  const tNorm = tWords.map((w) => normalizeSpoken(w));
  const close = (a: string, b: string) => Math.max(similarity(a, b), similarity(fold(a), fold(b)) * 0.97);
  // Recognisers sometimes glue words together ("hoşgeldiniz"): split those back along the target.
  const hWords = h
    .split(" ")
    .filter(Boolean)
    .flatMap((hw) => {
      for (let i = 0; i + 1 < tNorm.length; i++) {
        const a = tNorm[i].replace(/ /g, "");
        const b = tNorm[i + 1].replace(/ /g, "");
        if (hw.length >= a.length + 2 && close(hw, a + b) >= 0.85 && close(hw, a) < 0.74 && close(hw, b) < 0.74) return [hw.slice(0, a.length), hw.slice(a.length)];
      }
      return [hw];
    });
  const used = new Set<number>();
  const words = tWords.map((orig, i) => {
    // Compare without spaces, so "2 de" ↔ "ikide" and "1923" ↔ "bin dokuz yüz yirmi üç" line up.
    const w = tNorm[i].replace(/ /g, "");
    const span = tNorm[i].split(" ").length;
    let best: number[] = [];
    let bestScore = 0;
    for (let j = 0; j < hWords.length; j++) {
      for (const k of new Set([span, span + 1, Math.max(1, span - 1)])) {
        const idx = Array.from({ length: k }, (_, n) => j + n);
        if (idx.some((n) => n >= hWords.length || used.has(n))) continue;
        const sc = close(idx.map((n) => hWords[n]).join(""), w);
        if (sc > bestScore + 1e-9) {
          bestScore = sc;
          best = idx;
        }
      }
    }
    const need = w.length <= 3 ? 0.66 : 0.74;
    const ok = best.length > 0 && bestScore >= need;
    if (ok) best.forEach((n) => used.add(n));
    return { word: orig, ok };
  });
  const coverage = words.length ? words.filter((w) => w.ok).length / words.length : 0;
  const whole = close(h.replace(/ /g, ""), tNorm.join("").replace(/ /g, ""));
  // Extra words the learner said that aren't in the target pull the score down a little.
  const extra = Math.max(0, hWords.length - used.size);
  const penalty = Math.min(0.2, extra * 0.05);
  const score = Math.max(0, Math.min(1, 0.6 * coverage + 0.4 * whole - penalty));
  return { score, words };
}
