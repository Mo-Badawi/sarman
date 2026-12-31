/**
 * Content & core-logic checks. Run with: npm test
 * Validates curriculum integrity (ids, answers, references) and the
 * Turkish morphology + spaced-repetition engines.
 */
import { ACHIEVEMENTS } from "@/content/achievements";
import { ALPHABET } from "@/content/alphabet";
import { LESSONS, UNITS } from "@/content/curriculum";
import { exerciseById, grammarTest, listeningTest, STATIC_EXERCISES, vocabTest } from "@/content/exercises";
import { GRAMMAR } from "@/content/grammar";
import { SCENARIOS } from "@/content/scenarios";
import { TESTS, WRITING_TASKS } from "@/content/tests";
import type { Exercise } from "@/content/types";
import { VOCAB, VOCAB_BY_ID } from "@/content/vocabulary";
import { mastery, newCard, review } from "@/lib/fsrs";
import { emptyUserData } from "@/lib/model";
import { checkpointUnlocked, lessonUnlocked, nextStep, unitUnlocked } from "@/lib/progress";
import { aorist, checkTyped, lowerTr, numberToTr, speechMatch, future, locative, nounCase, past, PERSONS, plural, possessive, presentContinuous, questionParticle, toBe } from "@/lib/turkish";

let failures = 0;
let passes = 0;
function ok(cond: unknown, msg: string) {
  if (cond) passes++;
  else {
    failures++;
    console.error("✗ " + msg);
  }
}
function eq<T>(a: T, b: T, msg: string) {
  ok(a === b, `${msg}: expected “${String(b)}”, got “${String(a)}”`);
}

/* ── Vocabulary ── */
const ids = new Set<string>();
for (const w of VOCAB) {
  ok(!ids.has(w.id), `duplicate vocab id ${w.id}`);
  ids.add(w.id);
  ok(w.gloss.en && w.gloss.ar && w.emoji, `vocab ${w.id} needs gloss + emoji`);
  for (const r of w.related ?? []) ok(VOCAB_BY_ID[r], `vocab ${w.id} related → unknown ${r}`);
}
eq(ALPHABET.length, 29, "alphabet letters");

/* ── Exercises ── */
function checkEx(e: Exercise, where: string) {
  const at = `${where}/${e.id}`;
  for (const v of e.vocab ?? []) ok(VOCAB_BY_ID[v], `${at} → unknown vocab ${v}`);
  ok(e.explain?.en && e.explain?.ar && e.explain?.tr, `${at} explanation must exist in en/ar/tr`);
  switch (e.kind) {
    case "choice":
    case "listen":
    case "fill":
    case "dialogue":
      ok(e.answer >= 0 && e.answer < e.options.length, `${at} answer index out of range`);
      ok(e.options.length >= 2, `${at} needs ≥2 options`);
      if (e.kind === "fill") ok(e.sentence.split("___").length === 2, `${at} needs exactly one gap`);
      if (e.kind === "dialogue") ok(e.gap >= 0 && e.gap < e.lines.length, `${at} gap out of range`);
      {
        const texts = e.options.map((o) => JSON.stringify(o));
        ok(new Set(texts).size === texts.length, `${at} duplicate options`);
      }
      break;
    case "arrange": {
      ok(e.words.length >= 2, `${at} needs words`);
      for (const d of e.distractors ?? []) ok(!e.words.includes(d), `${at} distractor “${d}” is also a correct token`);
      break;
    }
    case "translate":
    case "type":
      ok(e.accept.length > 0, `${at} needs accepted answers`);
      break;
    case "suffix":
      for (const s of e.slots) ok(s.options.includes(s.answer), `${at} slot answer “${s.answer}” not among options`);
      break;
    case "match":
      ok(e.pairs.length >= 3, `${at} needs ≥3 pairs`);
      break;
  }
}
const exIds = new Map<string, string>();
for (const l of LESSONS) {
  ok(l.objectives.length > 0, `${l.id} needs objectives`);
  for (const v of l.vocab) ok(VOCAB_BY_ID[v], `${l.id} vocab → unknown ${v}`);
  for (const s of l.steps) {
    if (s.kind === "exercise") {
      ok(!exIds.has(s.ex.id) || exIds.get(s.ex.id) === l.id, `exercise id ${s.ex.id} reused in ${l.id} and ${exIds.get(s.ex.id)}`);
      exIds.set(s.ex.id, l.id);
      checkEx(s.ex, l.id);
    }
    if (s.kind === "vocab") for (const v of s.items) ok(VOCAB_BY_ID[v], `${l.id} vocab step → unknown ${v}`);
  }
  ok(l.steps.filter((s) => s.kind === "exercise").length >= 8, `${l.id} should have ≥8 exercises`);
}
ok(LESSONS.length >= 10, "A1 needs ≥10 lessons");
for (const t of TESTS) for (const e of t.exercises ?? []) checkEx(e, t.id);
for (const s of SCENARIOS) {
  const roles = new Set(s.roles.map((r) => r.id));
  for (const l of s.lines) ok(roles.has(l.speaker), `${s.id} line speaker ${l.speaker} not a role`);
  for (const v of s.vocab) ok(VOCAB_BY_ID[v], `${s.id} vocab → unknown ${v}`);
  for (const e of s.questions) checkEx(e, s.id);
}
for (const g of GRAMMAR) {
  ok(g.rules.length > 0 && g.sections.length > 0, `grammar ${g.id} needs rules + sections`);
  for (const l of g.lessons) ok(LESSONS.some((x) => x.id === l), `grammar ${g.id} → unknown lesson ${l}`);
  for (const v of g.vocab) ok(VOCAB_BY_ID[v], `grammar ${g.id} → unknown vocab ${v}`);
}
for (const u of UNITS) {
  for (const l of u.lessons) ok(LESSONS.some((x) => x.id === l), `${u.id} → unknown lesson ${l}`);
  ok(TESTS.some((t) => t.id === u.checkpoint), `${u.id} → unknown checkpoint ${u.checkpoint}`);
}
for (const w of WRITING_TASKS) ok(UNITS.some((u) => u.id === w.unit), `writing ${w.id} → unknown unit`);
// Every model answer must be accepted by the writing page: word minimum + all of its checks.
for (const w of WRITING_TASKS) {
  const min = w.minWords ?? 15;
  const n = w.model.trim().split(/\s+/).length;
  ok(n >= min, `writing ${w.id}: model has ${n} words, minimum is ${min}`);
  const text = lowerTr(w.model);
  for (const c of w.checks) ok("any" in c && c.any ? c.any.some((x) => text.includes(x)) : new RegExp((c as { regex: string }).regex, "u").test(text), `writing ${w.id}: model fails check ${c.id}`);
}
ok(new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length, "duplicate achievement ids");
ok(Object.keys(STATIC_EXERCISES).length > 150, "exercise index populated");
eq(exerciseById("g-mean-elma")?.kind, "choice", "generated exercise id round-trips");

/* ── Generated tests ── */
const known = VOCAB.slice(0, 40).map((w) => w.id);
for (let i = 0; i < 300; i++) {
  const v = vocabTest(known);
  eq(v.length, 15, "vocab test length");
  v.forEach((e) => checkEx(e, "vocab-test"));
  listeningTest(known, LESSONS.map((l) => l.id)).forEach((e) => checkEx(e, "listening-test"));
}
ok(grammarTest(LESSONS.map((l) => l.id)).length === 12, "grammar test has 12 items");

/* ── Morphology ── */
eq(plural("ev").word, "evler", "plural ev");
eq(plural("kitap").word, "kitaplar", "plural kitap");
eq(plural("göz").word, "gözler", "plural göz");
eq(locative("ev").word, "evde", "locative ev");
eq(locative("okul").word, "okulda", "locative okul");
eq(locative("park").word, "parkta", "locative park (hard k)");
eq(locative("sokak").word, "sokakta", "locative sokak");
eq(questionParticle("çay").word, "çay mı", "question çay");
eq(questionParticle("doktor").word, "doktor mu", "question doktor");
eq(questionParticle("Türk").word, "Türk mü", "question Türk");
eq(toBe("öğrenci", "1s").word, "öğrenciyim", "öğrenciyim");
eq(toBe("doktor", "2s").word, "doktorsun", "doktorsun");
eq(toBe("Türk", "1p").word, "Türküz", "Türküz");
eq(toBe("öğretmen", "2p").word, "öğretmensiniz", "öğretmensiniz");
eq(toBe("öğrenci", "3p").word, "öğrenciler", "öğrenciler");
eq(presentContinuous("gelmek", "1s")?.word, "geliyorum", "geliyorum");
eq(presentContinuous("okumak", "2s")?.word, "okuyorsun", "okuyorsun");
eq(presentContinuous("beklemek", "1p")?.word, "bekliyoruz", "bekliyoruz");
eq(presentContinuous("gitmek", "3s")?.word, "gidiyor", "gidiyor");
eq(presentContinuous("yemek", "3p")?.word, "yiyorlar", "yiyorlar");
eq(presentContinuous("konuşmak", "2p")?.word, "konuşuyorsunuz", "konuşuyorsunuz");
eq(presentContinuous("içmek", "1s", true)?.word, "içmiyorum", "içmiyorum");
eq(presentContinuous("uyumak", "3s", true)?.word, "uyumuyor", "uyumuyor");
eq(presentContinuous("gel", "1s"), null, "non-infinitive rejected");
// ── A2 morphology: hand-verified paradigms
const para = (f: (w: string, p: (typeof PERSONS)[number]) => { word: string } | null, w: string) => PERSONS.map((p) => f(w, p)?.word).join(" ");
const A2_PARADIGMS: [string, string][] = [
  [para(possessive, "kitap"), "kitabım kitabın kitabı kitabımız kitabınız kitapları"],
  [para(possessive, "araba"), "arabam araban arabası arabamız arabanız arabaları"],
  [para(possessive, "çocuk"), "çocuğum çocuğun çocuğu çocuğumuz çocuğunuz çocukları"],
  [para(possessive, "renk"), "rengim rengin rengi rengimiz renginiz renkleri"],
  [para(possessive, "saat"), "saatim saatin saati saatimiz saatiniz saatleri"],
  [para(possessive, "su"), "suyum suyun suyu suyumuz suyunuz suları"],
  [para(past, "gitmek"), "gittim gittin gitti gittik gittiniz gittiler"],
  [para(past, "görmek"), "gördüm gördün gördü gördük gördünüz gördüler"],
  [para((w, p) => past(w, p, true), "yapmak"), "yapmadım yapmadın yapmadı yapmadık yapmadınız yapmadılar"],
  [para(future, "gitmek"), "gideceğim gideceksin gidecek gideceğiz gideceksiniz gidecekler"],
  [para(future, "okumak"), "okuyacağım okuyacaksın okuyacak okuyacağız okuyacaksınız okuyacaklar"],
  [para(future, "yemek"), "yiyeceğim yiyeceksin yiyecek yiyeceğiz yiyeceksiniz yiyecekler"],
  [para((w, p) => future(w, p, true), "gelmek"), "gelmeyeceğim gelmeyeceksin gelmeyecek gelmeyeceğiz gelmeyeceksiniz gelmeyecekler"],
  [para(aorist, "gelmek"), "gelirim gelirsin gelir geliriz gelirsiniz gelirler"],
  [para(aorist, "yapmak"), "yaparım yaparsın yapar yaparız yaparsınız yaparlar"],
  [para(aorist, "almak"), "alırım alırsın alır alırız alırsınız alırlar"],
  [para(aorist, "gitmek"), "giderim gidersin gider gideriz gidersiniz giderler"],
  [para(aorist, "çalışmak"), "çalışırım çalışırsın çalışır çalışırız çalışırsınız çalışırlar"],
  [para(aorist, "okumak"), "okurum okursun okur okuruz okursunuz okurlar"],
  [para(aorist, "görmek"), "görürüm görürsün görür görürüz görürsünüz görürler"],
  [para((w, p) => aorist(w, p, true), "gelmek"), "gelmem gelmezsin gelmez gelmeyiz gelmezsiniz gelmezler"],
];
for (const [got, want] of A2_PARADIGMS) eq(got, want, want.split(" ")[0] + " paradigm");
const CASES: [string, "acc" | "dat" | "abl" | "gen", string][] = [
  ["ev", "acc", "evi"], ["araba", "acc", "arabayı"], ["kitap", "acc", "kitabı"], ["park", "acc", "parkı"], ["su", "acc", "suyu"], ["otobüs", "acc", "otobüsü"],
  ["ev", "dat", "eve"], ["araba", "dat", "arabaya"], ["çocuk", "dat", "çocuğa"], ["saat", "dat", "saate"], ["okul", "dat", "okula"],
  ["ev", "abl", "evden"], ["kitap", "abl", "kitaptan"], ["otobüs", "abl", "otobüsten"], ["saat", "abl", "saatten"],
  ["araba", "gen", "arabanın"], ["kitap", "gen", "kitabın"], ["su", "gen", "suyun"], ["ev", "gen", "evin"],
];
for (const [w, c, want] of CASES) eq(nounCase(w, c).word, want, `${w} ${c}`);
eq(past("gel", "1s"), null, "past rejects non-infinitive");


/* ── Answer checking ── */
eq(checkTyped("Çay", ["çay"]).verdict, "correct", "case-insensitive");
eq(checkTyped("cay", ["çay"]).verdict, "accent", "missing cedilla accepted with warning");
eq(checkTyped("İstanbul'dayım.", ["İstanbul'dayım"]).verdict, "correct", "punctuation ignored");
eq(checkTyped("kahve", ["çay"]).verdict, "wrong", "wrong word");

/* ── Speech-recognition scoring ── */
eq(numberToTr(1923), "bin dokuz yüz yirmi üç", "number words");
eq(numberToTr(45), "kırk beş", "number words 45");
ok(speechMatch("MERHABA", "Merhaba!").score === 1, "speech: case and punctuation ignored");
ok(speechMatch("3 elma", "Üç elma").score > 0.95, "speech: digits spelled out");
ok(speechMatch("saat 2 de", "Saat ikide.").score > 0.95, "speech: split word joined");
ok(speechMatch("hoşgeldiniz", "Hoş geldiniz!").score > 0.95, "speech: glued words split");
ok(speechMatch("tesekkur ederim", "Teşekkür ederim.").score > 0.9, "speech: missing Turkish marks forgiven");
{
  const r = speechMatch("ben ankara da yaşıyorum", "Ben İstanbul’da yaşıyorum.");
  ok(r.score < 0.85 && r.words.map((w) => w.ok).join() === "true,false,true", "speech: the wrong word is marked");
  eq(r.words[1].word, "İstanbul’da", "speech: original spelling kept for display");
}
ok(speechMatch("günaydın", "İyi akşamlar").score < 0.2, "speech: different phrase scores low");
ok(speechMatch("", "Merhaba").score === 0, "speech: nothing heard scores 0");
for (const e of Object.values(STATIC_EXERCISES)) if (e.kind === "speak") ok(speechMatch(e.tr, e.tr).score > 0.99, `speech: target matches itself (${e.id})`);

/* ── FSRS ── */
let c = newCard("x", 0);
c = review(c, 3, 0);
ok(c.due > 0 && c.stability > 0, "first review schedules the card");
const goodInterval = c.due;
const again = review(newCard("x", 0), 1, 0);
ok(again.due < goodInterval, "Again schedules sooner than Good");
let t = 0;
let card = newCard("y", 0);
for (let i = 0; i < 6; i++) {
  card = review(card, 3, t);
  t = card.due;
}
eq(mastery(card), "mastered", "repeated Good reviews reach mastery");

/* ── Progression gating ── */
const d = emptyUserData("t");
ok(unitUnlocked(d, UNITS[0]) && !unitUnlocked(d, UNITS[1]), "only the first unit is open");
ok(lessonUnlocked(d, LESSONS[0]) && !lessonUnlocked(d, LESSONS[1]), "lessons unlock sequentially");
ok(!checkpointUnlocked(d, UNITS[0]), "checkpoint locked before lessons");
for (const l of UNITS[0].lessons) d.lessons[l] = { completed: true, best: 1, attempts: 1 };
ok(checkpointUnlocked(d, UNITS[0]), "checkpoint unlocks after lessons");
eq(nextStep(d).kind, "checkpoint", "next step is checkpoint");
d.tests[UNITS[0].checkpoint] = { best: 0.8, last: 0.8, passed: true, attempts: 1, at: 0 };
ok(unitUnlocked(d, UNITS[1]), "passing the checkpoint opens the next unit");
d.placementUnits = ["a1-u2", "a1-u3"];
ok(unitUnlocked(d, UNITS[3]), "placement credit opens later units");

console.log(`\n${passes} checks passed, ${failures} failed.`);
if (failures) process.exit(1);
