"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Headphones, Mic, Play, RotateCcw, Square, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ArrangeEx, ChoiceEx, DialogueEx, FillEx, ListenEx, MatchEx, SpeakEx, SuffixEx, TranslateEx, TypeEx } from "@/content/types";
import { useT } from "@/i18n";
import { shuffle } from "@/lib/random";
import { getRecognition, recognitionError, recognizeOnce, speak, stopSpeaking, useRecorder } from "@/lib/speech";
import { useStore, useUser } from "@/lib/store";
import { checkTyped, normalize, speechMatch, type SpokenWord } from "@/lib/turkish";
import { AudioButton, Illustration, Tr } from "../ui/primitives";
import { CheckButton, type ExProps, Feedbacker, KeyHint, OptionContent, optText, Prompt, TurkishKeys, choiceClass, useChoiceKeys } from "./shared";

function useSpeakNow() {
  const user = useUser();
  return (text: string, slow = false) => speak(text, { rate: slow ? 0.55 : user?.settings.ttsRate ?? 0.9, voiceURI: user?.settings.voiceURI });
}

/* ───────────────────────── Multiple choice / reading ───────────────────────── */

export function ChoiceView({ ex, status, onAnswer, reveal }: ExProps<ChoiceEx>) {
  const { loc, gloss, t } = useT();
  const order = useMemo(() => shuffle(ex.options.map((_, i) => i)), [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<number | null>(null);
  const [showTr, setShowTr] = useState(false);
  const picture = ex.options.every((o) => !("tr" in o) && !("gloss" in o) && !("text" in o));
  const done = status !== "idle";
  const check = () => sel !== null && onAnswer(sel === ex.answer, { given: optText(ex.options[sel], loc, gloss) });
  useChoiceKeys(order, sel, setSel, check, !done);

  return (
    <Feedbacker status={status}>
      <Prompt>{loc(ex.prompt)}</Prompt>
      {ex.passage && (
        <div className="card mb-5 p-4 sm:p-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-muted">{t("ex.passage")}</span>
            <AudioButton text={ex.passage.tr} slow size="sm" />
          </div>
          <p className="text-lg leading-relaxed" lang="tr" dir="ltr">
            {ex.passage.tr}
          </p>
          {done && reveal && (
            <button className="mt-2 text-sm font-semibold text-brand" onClick={() => setShowTr((v) => !v)}>
              {showTr ? t("common.hideTranslation") : t("common.showTranslation")}
            </button>
          )}
          {showTr && <p className="mt-2 text-sm text-muted">{gloss(ex.passage.gloss)}</p>}
        </div>
      )}
      {ex.stimulus && (
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          {ex.stimulus.emoji && <Illustration emoji={ex.stimulus.emoji} size="xl" />}
          {ex.stimulus.tr && (
            <div className="flex items-center gap-3">
              <Tr className="text-2xl font-bold sm:text-3xl">{ex.stimulus.tr}</Tr>
              <AudioButton text={ex.stimulus.tr} slow={ex.stimulus.audio} />
            </div>
          )}
          {ex.stimulus.gloss && <p className="text-2xl font-bold">“{gloss(ex.stimulus.gloss)}”</p>}
        </div>
      )}
      <div className={clsx("grid gap-3", picture ? "grid-cols-2 sm:grid-cols-4" : ex.options.length > 3 ? "sm:grid-cols-2" : "")}>
        {order.map((i, k) => {
          const o = ex.options[i];
          const state = !done ? (sel === i ? "selected" : "idle") : reveal && i === ex.answer ? "correct" : sel === i ? (i === ex.answer ? "correct" : "wrong") : "dim";
          return (
            <button key={i} data-opt={i} type="button" disabled={done} aria-pressed={sel === i} onClick={() => setSel(i)} className={clsx(choiceClass(state), picture && "flex justify-center py-5")}>
              {!done && <KeyHint n={k + 1} />}
              <OptionContent opt={o} showLabel={done} />
            </button>
          );
        })}
      </div>
      {!done && <CheckButton disabled={sel === null} onClick={check} />}
    </Feedbacker>
  );
}

/* ───────────────────────── Listen & identify ───────────────────────── */

export function ListenView({ ex, status, onAnswer, reveal }: ExProps<ListenEx>) {
  const { loc, gloss, t } = useT();
  const say = useSpeakNow();
  const order = useMemo(() => shuffle(ex.options.map((_, i) => i)), [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<number | null>(null);
  const done = status !== "idle";
  const check = () => sel !== null && onAnswer(sel === ex.answer, { given: optText(ex.options[sel], loc, gloss) });
  useChoiceKeys(order, sel, setSel, check, !done);
  useEffect(() => {
    const id = setTimeout(() => say(ex.audio), 350);
    return () => clearTimeout(id);
  }, [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Feedbacker status={status}>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <div className="mb-7 flex items-center justify-center gap-4">
        <button type="button" onClick={() => say(ex.audio)} className="grid h-24 w-24 place-items-center rounded-3xl bg-brand text-white shadow-press transition hover:brightness-110 active:translate-y-px dark:text-bg" aria-label={t("common.listen")}>
          <Headphones size={40} />
        </button>
        <button type="button" onClick={() => say(ex.audio, true)} className="btn-ghost h-14" aria-label={t("common.slow")}>
          🐢 {t("common.slow")}
        </button>
      </div>
      {done && reveal && (
        <p className="mb-4 text-center text-lg">
          <Tr className="font-bold text-brand">{ex.audio}</Tr>
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {order.map((i, k) => {
          const state = !done ? (sel === i ? "selected" : "idle") : reveal && i === ex.answer ? "correct" : sel === i ? (i === ex.answer ? "correct" : "wrong") : "dim";
          return (
            <button key={i} data-opt={i} type="button" disabled={done} aria-pressed={sel === i} onClick={() => setSel(i)} className={choiceClass(state)}>
              {!done && <KeyHint n={k + 1} />}
              <OptionContent opt={ex.options[i]} />
            </button>
          );
        })}
      </div>
      {!done && <CheckButton disabled={sel === null} onClick={check} />}
    </Feedbacker>
  );
}

/* ───────────────────────── Matching ───────────────────────── */

export function MatchView({ ex, onAnswer }: ExProps<MatchEx>) {
  const { loc, t } = useT();
  const say = useSpeakNow();
  const left = useMemo(() => shuffle(ex.pairs.map((_, i) => i)), [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const right = useMemo(() => shuffle(ex.pairs.map((_, i) => i)), [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<{ side: "l" | "r"; i: number } | null>(null);
  const [matched, setMatched] = useState<number[]>([]);
  const [flash, setFlash] = useState<{ l: number; r: number } | null>(null);
  const mistakes = useRef(0);
  const finished = useRef(false);

  function pick(side: "l" | "r", i: number) {
    if (matched.includes(i) || finished.current) return;
    const o = side === "l" ? ex.pairs[i].left : ex.pairs[i].right;
    if ("tr" in o) say(o.tr);
    if (!sel || sel.side === side) return setSel({ side, i });
    const l = side === "l" ? i : sel.i;
    const r = side === "r" ? i : sel.i;
    setSel(null);
    if (l === r) {
      const next = [...matched, l];
      setMatched(next);
      if (next.length === ex.pairs.length) {
        finished.current = true;
        setTimeout(() => onAnswer(mistakes.current === 0, { given: `${mistakes.current} ✗` }), 350);
      }
    } else {
      mistakes.current++;
      setFlash({ l, r });
      setTimeout(() => setFlash(null), 600);
    }
  }

  const cls = (side: "l" | "r", i: number) => {
    if (matched.includes(i)) return choiceClass("correct") + " opacity-70";
    if (flash && (side === "l" ? flash.l : flash.r) === i) return choiceClass("wrong");
    if (sel?.side === side && sel.i === i) return choiceClass("selected");
    return choiceClass("idle");
  };

  return (
    <div>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <p className="-mt-3 mb-4 text-sm text-muted">{t("ex.tapPairs")}</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-3">
          {left.map((i) => (
            <motion.button layout key={`l${i}`} data-pair={i} type="button" aria-pressed={sel?.side === "l" && sel.i === i} disabled={matched.includes(i)} onClick={() => pick("l", i)} className={clsx(cls("l", i), "min-h-14")}>
              <OptionContent opt={ex.pairs[i].left} />
            </motion.button>
          ))}
        </div>
        <div className="space-y-3">
          {right.map((i) => (
            <motion.button layout key={`r${i}`} data-pair={i} type="button" aria-pressed={sel?.side === "r" && sel.i === i} disabled={matched.includes(i)} onClick={() => pick("r", i)} className={clsx(cls("r", i), "min-h-14")}>
              <span className="[&_.h-24]:h-12 [&_.h-24]:w-12 [&_.h-24]:text-2xl">
                <OptionContent opt={ex.pairs[i].right} />
              </span>
            </motion.button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Fill in the blank ───────────────────────── */

export function FillView({ ex, status, onAnswer, reveal }: ExProps<FillEx>) {
  const { loc, gloss } = useT();
  const order = useMemo(() => shuffle(ex.options.map((_, i) => i)), [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<number | null>(null);
  const done = status !== "idle";
  const [before, after] = ex.sentence.split("___");
  const shown = done && reveal ? ex.options[ex.answer] : sel !== null ? ex.options[sel] : null;
  const full = ex.sentence.replace("___", ex.options[ex.answer]).replace(/\s+([?.!,])/g, "$1");
  const check = () => sel !== null && onAnswer(sel === ex.answer, { given: ex.options[sel] });
  useChoiceKeys(order, sel, setSel, check, !done);

  return (
    <Feedbacker status={status}>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <div className="card mb-6 p-5 text-center">
        <p className="text-2xl font-semibold leading-loose sm:text-3xl" lang="tr" dir="ltr">
          {before}
          <span className={clsx("mx-1 inline-block min-w-20 rounded-lg border-b-4 px-2", !shown && "border-line text-transparent", shown && !done && "border-brand text-brand", done && (status === "correct" || reveal ? "border-good text-good" : "border-bad text-bad"))}>
            {shown ?? "____"}
          </span>
          {after}
        </p>
        <p className="mt-2 text-muted">{gloss(ex.gloss)}</p>
        {done && reveal && <AudioButton text={full} size="sm" className="mt-3" />}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {order.map((i) => (
          <button
            key={i}
            data-opt={i}
            type="button"
            disabled={done}
            aria-pressed={sel === i}
            onClick={() => setSel(i)}
            className={clsx("min-h-12 rounded-xl border-2 px-5 text-lg font-semibold transition", sel === i ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface hover:border-brand/50", done && "opacity-60")}
            lang="tr"
          >
            {ex.options[i]}
          </button>
        ))}
      </div>
      {!done && <CheckButton disabled={sel === null} onClick={check} />}
    </Feedbacker>
  );
}

/* ───────────────────────── Arrange words ───────────────────────── */

export function ArrangeView({ ex, status, onAnswer, reveal }: ExProps<ArrangeEx>) {
  const { loc, gloss, t } = useT();
  const bank = useMemo(() => shuffle([...ex.words, ...(ex.distractors ?? [])].map((w, i) => ({ id: i, w }))), [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState<number[]>([]);
  const done = status !== "idle";
  const say = useSpeakNow();

  function check() {
    const given = picked.map((id) => bank.find((b) => b.id === id)!.w);
    const g = normalize(given.join(" "));
    const ok = [ex.words, ...(ex.alternatives ?? [])].some((ans) => normalize(ans.join(" ")) === g);
    onAnswer(ok, { given: given.join(" ") });
  }

  return (
    <Feedbacker status={status}>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <div className="mb-4 flex items-center gap-3">
        <span className="text-3xl" aria-hidden>
          💬
        </span>
        <p className="text-lg font-semibold">“{gloss(ex.gloss)}”</p>
      </div>
      <div className={clsx("mb-5 flex min-h-[4.5rem] flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed p-3", done ? (status === "correct" ? "border-good bg-good-soft" : "border-bad bg-bad-soft") : "border-line")} dir="ltr" lang="tr">
        <AnimatePresence>
          {picked.map((id) => (
            <motion.button
              layout
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              key={id}
              type="button"
              disabled={done}
              onClick={() => setPicked((p) => p.filter((x) => x !== id))}
              className="rounded-xl border border-line bg-surface px-3.5 py-2 text-lg font-semibold shadow-card"
            >
              {bank.find((b) => b.id === id)!.w}
            </motion.button>
          ))}
        </AnimatePresence>
        {!picked.length && <span className="text-sm text-muted">{t("ex.tapWords")}</span>}
      </div>
      {done && reveal && status === "wrong" && (
        <p className="mb-4 text-lg" dir="ltr" lang="tr">
          ✅ <b>{ex.words.join(" ")}</b>
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-2" dir="ltr" lang="tr">
        {bank.map((b) => {
          const used = picked.includes(b.id);
          return (
            <button
              key={b.id}
              data-word={b.id}
              type="button"
              disabled={used || done}
              onClick={() => {
                say(b.w);
                setPicked((p) => [...p, b.id]);
              }}
              className={clsx("rounded-xl border-2 px-3.5 py-2 text-lg font-semibold transition", used ? "border-line bg-surface-2 text-transparent" : "border-line bg-surface hover:border-brand/60")}
            >
              {b.w}
            </button>
          );
        })}
      </div>
      {!done && (
        <div className="mt-6 flex justify-between gap-3">
          <button type="button" className="btn-ghost" onClick={() => setPicked([])} disabled={!picked.length}>
            <RotateCcw size={16} /> {t("ex.clear")}
          </button>
          <button type="button" className="btn-primary px-10" disabled={!picked.length} onClick={check}>
            {t("common.check")}
          </button>
        </div>
      )}
    </Feedbacker>
  );
}

/* ───────────────────────── Typed answers (translate / type / dictation) ───────────────────────── */

function TypedInput({ accept, status, onAnswer, reveal }: { accept: string[]; status: ExProps<TypeEx>["status"]; onAnswer: ExProps<TypeEx>["onAnswer"]; reveal: boolean }) {
  const { t } = useT();
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const done = status !== "idle";
  const submit = () => {
    const r = checkTyped(value, accept);
    onAnswer(r.verdict !== "wrong", { given: value, accent: r.verdict === "accent" ? r.matched : undefined });
  };
  useEffect(() => ref.current?.focus(), []);
  return (
    <div>
      <input
        ref={ref}
        value={value}
        disabled={done}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && value.trim() && !done && submit()}
        placeholder={t("common.typeHere")}
        lang="tr"
        dir="ltr"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={clsx("input h-14 text-xl", done && status === "correct" && "border-good bg-good-soft", done && status === "wrong" && "border-bad bg-bad-soft")}
      />
      {done && reveal && status === "wrong" && (
        <p className="mt-3 text-lg">
          ✅ <Tr className="font-bold">{accept[0]}</Tr>
        </p>
      )}
      {!done && <TurkishKeys inputRef={ref} value={value} onChange={setValue} />}
      {!done && <CheckButton disabled={!value.trim()} onClick={submit} />}
    </div>
  );
}

export function TranslateView({ ex, status, onAnswer, reveal }: ExProps<TranslateEx>) {
  const { loc, gloss } = useT();
  return (
    <Feedbacker status={status}>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <div className="mb-5 flex items-center gap-3 rounded-2xl bg-surface-2 p-4">
        <span className="text-3xl" aria-hidden>
          🗨️
        </span>
        <p className="text-xl font-semibold">{gloss(ex.source)}</p>
      </div>
      {ex.hint && <p className="mb-3 text-sm text-muted">{loc(ex.hint)}</p>}
      <TypedInput accept={ex.accept} status={status} onAnswer={onAnswer} reveal={reveal} />
    </Feedbacker>
  );
}

export function TypeView({ ex, status, onAnswer, reveal }: ExProps<TypeEx>) {
  const { loc, gloss, t } = useT();
  const say = useSpeakNow();
  useEffect(() => {
    if (!ex.dictation) return;
    const id = setTimeout(() => say(ex.accept[0]), 350);
    return () => clearTimeout(id);
  }, [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Feedbacker status={status}>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <div className="mb-6 flex flex-col items-center gap-3">
        {ex.dictation ? (
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => say(ex.accept[0])} className="grid h-20 w-20 place-items-center rounded-3xl bg-brand text-white shadow-press dark:text-bg" aria-label={t("common.listen")}>
              <Headphones size={34} />
            </button>
            <button type="button" onClick={() => say(ex.accept[0], true)} className="btn-ghost">
              🐢 {t("common.slow")}
            </button>
          </div>
        ) : (
          <>
            {ex.emoji && <Illustration emoji={ex.emoji} size="xl" />}
            {ex.gloss && <p className="text-2xl font-bold">“{gloss(ex.gloss)}”</p>}
          </>
        )}
      </div>
      <TypedInput accept={ex.accept} status={status} onAnswer={onAnswer} reveal={reveal} />
    </Feedbacker>
  );
}

/* ───────────────────────── Suffix builder ───────────────────────── */

export function SuffixView({ ex, status, onAnswer, reveal }: ExProps<SuffixEx>) {
  const { loc, gloss, t } = useT();
  const [chosen, setChosen] = useState<(string | null)[]>(ex.slots.map(() => null));
  const done = status !== "idle";
  const shown = done && reveal ? ex.slots.map((s) => s.answer) : chosen;
  const clean = (s: string | null) => (s === "—" ? "" : s ?? "");
  const word = ex.root + shown.map(clean).join("");

  return (
    <Feedbacker status={status}>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <p className="mb-5 text-muted">
        <Tr className="font-semibold text-ink">{ex.root}</Tr> = {gloss(ex.rootGloss)} → <b className="text-ink">“{gloss(ex.target)}”</b>
      </p>
      <div className="card mb-6 flex flex-wrap items-center justify-center gap-1 p-6" dir="ltr" lang="tr">
        <span className="rounded-xl bg-surface-2 px-3 py-2 text-3xl font-bold">{ex.root}</span>
        {shown.map((s, i) => (
          <motion.span
            key={`${i}-${s}`}
            initial={{ y: -12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className={clsx(
              "rounded-xl px-3 py-2 text-3xl font-bold",
              s ? (done ? (status === "correct" || reveal ? "bg-good-soft text-good" : "bg-bad-soft text-bad") : "bg-accent-soft text-accent") : "border-2 border-dashed border-line text-muted",
            )}
          >
            {s ? (s === "—" ? "∅" : s) : "?"}
          </motion.span>
        ))}
      </div>
      {(done || chosen.every(Boolean)) && (
        <div className="-mt-3 mb-5 flex items-center justify-center gap-2">
          <Tr className="text-xl font-semibold">{word}</Tr>
          <AudioButton text={word} size="sm" />
        </div>
      )}
      <div className="space-y-4">
        {ex.slots.map((slot, si) => (
          <div key={si}>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
              {si + 1}. {loc(slot.role)}
            </p>
            <div className="flex flex-wrap gap-2" dir="ltr">
              {slot.options.map((o) => (
                <button
                  key={o}
                  data-slot={si}
                  data-val={o}
                  type="button"
                  disabled={done}
                  onClick={() => setChosen((c) => c.map((x, j) => (j === si ? o : x)))}
                  className={clsx("min-h-11 min-w-14 rounded-xl border-2 px-4 text-lg font-semibold transition", chosen[si] === o ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:border-accent/50")}
                  lang="tr"
                >
                  {o === "—" ? "∅" : `-${o}`}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {!done && (
        <CheckButton
          disabled={!chosen.every(Boolean)}
          onClick={() => onAnswer(chosen.every((c, i) => c === ex.slots[i].answer), { given: ex.root + chosen.map(clean).join("") })}
          label={t("common.check")}
        />
      )}
    </Feedbacker>
  );
}

/* ───────────────────────── Dialogue gap ───────────────────────── */

export function DialogueView({ ex, status, onAnswer, reveal }: ExProps<DialogueEx>) {
  const { loc, gloss } = useT();
  const order = useMemo(() => shuffle(ex.options.map((_, i) => i)), [ex.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<number | null>(null);
  const done = status !== "idle";
  const me = ex.lines[ex.gap].speaker;
  const check = () => sel !== null && onAnswer(sel === ex.answer, { given: ex.options[sel] });
  useChoiceKeys(order, sel, setSel, check, !done);

  return (
    <Feedbacker status={status}>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <div className="mb-6 space-y-3">
        {ex.lines.map((line, i) => {
          const mine = line.speaker === me;
          const isGap = i === ex.gap;
          const text = isGap ? (done && reveal ? ex.options[ex.answer] : sel !== null ? ex.options[sel] : "…") : line.tr;
          return (
            <div key={i} className={clsx("flex", mine ? "justify-end" : "justify-start")}>
              <div className={clsx("max-w-[85%] rounded-2xl px-4 py-3", mine ? "rounded-ee-md bg-brand text-white dark:text-bg" : "rounded-es-md bg-surface-2", isGap && !done && "ring-2 ring-dashed ring-brand/50")}>
                <p className="mb-0.5 text-xs font-bold opacity-90">{line.speaker}</p>
                <div className="flex items-center gap-2">
                  <Tr className="text-lg font-semibold">{text}</Tr>
                  {(!isGap || done) && text !== "…" && <AudioButton text={text} size="sm" />}
                </div>
                {(!isGap || done) && <p className="mt-1 text-sm opacity-90">{gloss(line.gloss)}</p>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="grid gap-3">
        {order.map((i, k) => {
          const state = !done ? (sel === i ? "selected" : "idle") : reveal && i === ex.answer ? "correct" : sel === i ? (i === ex.answer ? "correct" : "wrong") : "dim";
          return (
            <button key={i} data-opt={i} type="button" disabled={done} aria-pressed={sel === i} onClick={() => setSel(i)} className={choiceClass(state)}>
              {!done && <KeyHint n={k + 1} />}
              <Tr className="font-semibold">{ex.options[i]}</Tr>
            </button>
          );
        })}
      </div>
      {!done && <CheckButton disabled={sel === null} onClick={check} />}
    </Feedbacker>
  );
}

/* ───────────────────────── Speaking practice ───────────────────────── */

const isIOS = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1));

export function SpeakPanel({ text, glossText, onDone }: { text: string; glossText?: string; onDone?: (practised: boolean) => void }) {
  const { t, pct } = useT();
  const rec = useRecorder();
  const recordSpeaking = useStore((s) => s.recordSpeaking);
  const [heard, setHeard] = useState<{ text: string; score: number; words: SpokenWord[] } | null>(null);
  const [live, setLive] = useState("");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const practised = useRef(false);
  const session = useRef<ReturnType<typeof recognizeOnce> | null>(null);
  const [canRecognize, setCanRecognize] = useState(false);
  useEffect(() => setCanRecognize(!!getRecognition()), []);
  // Stop listening if the learner leaves the question.
  useEffect(() => () => session.current?.abort(), []);

  const markPractised = () => {
    if (!practised.current) {
      practised.current = true;
      recordSpeaking();
    }
  };

  async function recognize() {
    if (listening) {
      session.current?.stop();
      return;
    }
    // The model voice or a running recording would be heard by (or block) the recogniser.
    stopSpeaking();
    if (rec.state === "recording") rec.stop();
    setError(null);
    setHeard(null);
    setLive("");
    setListening(true);
    const s = recognizeOnce("tr-TR", { onInterim: setLive });
    session.current = s;
    try {
      const alts = await s.promise;
      if (!alts.length) setError(t("ex.nothingHeard"));
      else {
        const best = alts.map((a) => ({ text: a, ...speechMatch(a, text) })).sort((x, y) => y.score - x.score)[0];
        setHeard(best);
        markPractised();
      }
    } catch (e) {
      const why = recognitionError((e as Error).message);
      if (why !== "aborted")
        setError(
          why === "denied" ? `${t("ex.micDenied")}${isIOS() ? ` ${t("ex.iosSpeech")}` : ""}` : why === "noMic" ? t("ex.noMic") : why === "network" ? t("ex.recNetwork") : why === "unsupported" ? t("ex.recognitionUnsupported") : t("ex.nothingHeard"),
        );
    } finally {
      if (session.current === s) session.current = null;
      setListening(false);
      setLive("");
    }
  }

  const verdict = heard ? (heard.score >= 0.85 ? "great" : heard.score >= 0.6 ? "close" : "retry") : null;
  const hits = heard?.words.filter((w) => w.ok).length ?? 0;

  return (
    <div>
      <div className="card mb-5 flex flex-col items-center gap-3 p-6 text-center">
        <p className="text-2xl font-bold sm:text-3xl" lang="tr" dir="ltr" data-testid="speak-target">
          {heard
            ? heard.words.map((w, i) => (
                <span key={i} className={clsx("inline-block rounded-md px-0.5", w.ok ? "text-good" : "text-bad underline decoration-wavy decoration-2 underline-offset-4")}>
                  {w.word}
                  {i < heard.words.length - 1 ? "\u00a0" : ""}
                </span>
              ))
            : text}
        </p>
        {heard && <span className="sr-only">{t("ex.wordsHit", { a: hits, b: heard.words.length })}</span>}
        {glossText && <p className="text-muted">{glossText}</p>}
        <div className="mt-1 flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted">{t("ex.model")}</span>
          <AudioButton text={text} slow />
        </div>
      </div>

      {canRecognize && (
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            data-testid="speak-mic"
            onClick={recognize}
            aria-pressed={listening}
            aria-label={listening ? t("ex.tapToStop") : t("ex.speakNow")}
            className={clsx(
              "relative grid h-20 w-20 place-items-center rounded-full text-white shadow-[0_5px_0_rgb(0_0_0/0.18)] transition active:translate-y-1 active:shadow-none",
              listening ? "bg-bad" : "bg-brand hover:brightness-110",
            )}>
            {listening && <span className="absolute inset-0 animate-ping rounded-full bg-bad/40" aria-hidden />}
            {listening ? <Square size={26} className="relative" /> : <Mic size={32} />}
          </button>
          <p className="text-sm font-bold text-muted" aria-live="polite">
            {listening ? t("ex.tapToStop") : heard ? t("ex.speakAgain") : t("ex.speakNow")}
          </p>
          {listening && live && (
            <p className="text-lg font-semibold text-ink/80" lang="tr" dir="ltr" data-testid="speak-live">
              “{live}”
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-center text-sm text-bad">
          {error}
        </p>
      )}
      {heard && verdict && (
        <div role="status" data-testid="speak-result" data-score={heard.score.toFixed(2)} className={clsx("mt-4 rounded-2xl p-4 text-center", verdict === "great" ? "bg-good-soft" : verdict === "close" ? "bg-gold-soft" : "bg-bad-soft")}>
          <p className="text-lg font-extrabold">{t(verdict === "great" ? "ex.speakGreat" : verdict === "close" ? "ex.speakClose" : "ex.speakRetry")}</p>
          <p className="mt-1">
            <span className="font-semibold">{t("ex.youSaid")}:</span>{" "}
            <span lang="tr" dir="ltr">
              “{heard.text}”
            </span>
          </p>
          <p className="mt-1 text-sm font-bold">
            {t("ex.match", { pct: pct(heard.score).replace(/[%٪]/g, "") })} · {t("ex.wordsHit", { a: hits, b: heard.words.length })}
          </p>
          <p className="mt-2 text-xs text-muted">{t("ex.recognitionNote")}</p>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        {rec.state !== "recording" ? (
          <button
            type="button"
            className={canRecognize ? "btn-ghost" : "btn-accent"}
            disabled={listening}
            onClick={() => {
              stopSpeaking();
              void rec.start();
            }}>
            <Mic size={18} /> {canRecognize ? t("ex.recordSelf") : t("ex.record")}
          </button>
        ) : (
          <button
            type="button"
            className="btn-accent animate-pulse"
            onClick={() => {
              rec.stop();
              markPractised();
            }}>
            <Square size={16} /> {t("ex.stop")}
          </button>
        )}
        {rec.state === "ready" && (
          <button type="button" className="btn-ghost" onClick={rec.play}>
            <Play size={16} /> {t("ex.playMine")}
          </button>
        )}
      </div>
      {rec.state === "denied" && <p className="mt-3 text-center text-sm text-bad">{t("ex.micDenied")}</p>}
      {rec.state === "unsupported" && <p className="mt-3 text-center text-sm text-muted">{t("ex.recordUnsupported")}</p>}
      {!canRecognize && <p className="mt-3 text-center text-xs text-muted">{t("ex.recognitionUnsupported")}</p>}
      {onDone && (
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <p className="me-auto self-center text-xs font-semibold text-muted">{t("ex.notScored")}</p>
          <button type="button" className="btn-primary" onClick={() => onDone(practised.current)}>
            <Check size={16} /> {practised.current ? t("ex.selfGood") : t("common.continue")}
          </button>
        </div>
      )}
    </div>
  );
}

export function SpeakView({ ex, status, onAnswer }: ExProps<SpeakEx>) {
  const { loc, gloss, t } = useT();
  return (
    <div>
      <Prompt>{loc(ex.prompt)}</Prompt>
      <p className="-mt-3 mb-4 text-sm text-muted">{t("ex.speakIntro")}</p>
      {status === "idle" ? <SpeakPanel text={ex.tr} glossText={gloss(ex.gloss)} onDone={() => onAnswer(true, { ungraded: true })} /> : <p className="text-center text-good">✓</p>}
    </div>
  );
}

export { X };
