"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Exercise, L10n, Step } from "@/content/types";
import { useT } from "@/i18n";
import { sarmanSay } from "@/lib/sarman-voice";
import { sfxCombo, sfxTap } from "@/lib/sfx";
import { chime, stopSpeaking } from "@/lib/speech";
import { useStore, useUser } from "@/lib/store";
import { ExerciseView, FeedbackPanel } from "../exercises/ExerciseView";
import type { AnswerInfo, Status } from "../exercises/shared";
import { ProgressBar } from "../ui/primitives";
import { VoiceNotice } from "../ui/VoiceNotice";
import { TeachView } from "./Teach";

export interface PlayerResult {
  firstTry: Record<string, boolean>;
  given: Record<string, string>;
  graded: number;
  correct: number;
  seconds: number;
  exercises: Exercise[];
}

interface Item {
  key: string;
  step: Step;
  recycled: number;
}

const MAX_RECYCLE = 2;

/**
 * Plays a sequence of teaching steps and exercises.
 * - lesson/practice: instant feedback, "try again", wrong answers recycled to the end
 * - test: no feedback until the end (results page reviews every answer)
 */
export function Player({
  steps,
  mode,
  source,
  objectives,
  title,
  onExit,
  onFinish,
  shouldStop,
}: {
  steps: Step[];
  mode: "lesson" | "practice" | "test";
  source: string;
  objectives?: L10n[];
  title?: string;
  onExit: () => void;
  onFinish: (r: PlayerResult) => void;
  /** Test mode only: checked after each answer; returning true ends the test early (adaptive placement). */
  shouldStop?: (firstTry: Record<string, boolean>) => boolean;
}) {
  const { t } = useT();
  const user = useUser();
  const recordAnswer = useStore((s) => s.recordAnswer);
  const addStudyTime = useStore((s) => s.addStudyTime);

  const [queue, setQueue] = useState<Item[]>(() => steps.filter((s) => mode !== "test" || s.kind === "exercise").map((s, i) => ({ key: `s${i}`, step: s, recycled: 0 })));
  const [idx, setIdx] = useState(0);
  /** Furthest step reached; steps before it can be revisited with the arrows. */
  const [furthest, setFurthest] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [info, setInfo] = useState<AnswerInfo | undefined>();
  const [attempt, setAttempt] = useState(0);
  const [combo, setCombo] = useState(0);
  const firstTry = useRef<Record<string, boolean>>({});
  const given = useRef<Record<string, string>>({});
  const started = useRef(Date.now());
  const finished = useRef(false);

  const item = queue[idx];
  const reveal = mode !== "test";
  const total = queue.length;

  const elapsed = () => Math.round((Date.now() - started.current) / 1000);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    const seconds = elapsed();
    addStudyTime(seconds);
    const exercises = steps.flatMap((s) => (s.kind === "exercise" && s.ex.kind !== "speak" ? [s.ex] : []));
    const graded = exercises.filter((e) => e.id in firstTry.current).length;
    const correct = exercises.filter((e) => firstTry.current[e.id]).length;
    onFinish({ firstTry: firstTry.current, given: given.current, graded, correct, seconds, exercises });
  }, [steps, onFinish, addStudyTime]);

  const advance = useCallback(() => {
    stopSpeaking();
    setStatus("idle");
    setInfo(undefined);
    setAttempt(0);
    if (idx + 1 >= queue.length) finish();
    else {
      setIdx(idx + 1);
      setFurthest((f) => Math.max(f, idx + 1));
    }
  }, [idx, queue.length, finish]);

  const canNavigate = mode !== "test";
  const revisiting = idx < furthest;

  /** Wrong answers on the live question go back into the queue, also when the learner steps away. */
  function recycleIfWrong() {
    if (status === "wrong" && !revisiting && item.recycled < MAX_RECYCLE && mode !== "test") {
      setQueue((q) => [...q, { ...item, key: `${item.key}r`, recycled: item.recycled + 1 }]);
    }
  }

  function goTo(target: number) {
    if (!canNavigate || target < 0 || target > furthest || target === idx) return;
    recycleIfWrong();
    stopSpeaking();
    setStatus("idle");
    setInfo(undefined);
    setAttempt(0);
    setIdx(target);
  }

  function handleAnswer(correct: boolean, inf?: AnswerInfo) {
    if (!item || item.step.kind !== "exercise") return;
    const ex = item.step.ex;
    if (inf?.ungraded) return advance();
    if (!(ex.id in firstTry.current)) {
      firstTry.current[ex.id] = correct;
      given.current[ex.id] = inf?.given ?? "";
      recordAnswer(ex, correct, source);
    }
    if (mode === "test") {
      if (shouldStop?.(firstTry.current)) {
        stopSpeaking();
        return finish();
      }
      return advance();
    }
    // Only first tries build a combo; a mistake resets it. A second look at an earlier question leaves it alone.
    const next = revisiting ? combo : correct && attempt === 0 && item.recycled === 0 ? combo + 1 : correct ? combo : 0;
    setCombo(next);
    const milestone = correct && next !== combo && (next === 3 || next === 5 || next % 5 === 0);
    if (user?.settings.sfx) {
      chime(correct ? "good" : "bad");
      if (milestone) sfxCombo(next);
    }
    // Sarman has his own switch (Settings → Sounds) and is checked inside sarmanSay.
    sarmanSay(!correct ? "wrong" : milestone ? "combo" : "correct", { delay: 0.3 });
    setInfo(inf);
    setStatus(correct ? "correct" : "wrong");
  }

  function continueAfterFeedback() {
    recycleIfWrong();
    advance();
  }

  function retry() {
    setStatus("idle");
    setInfo(undefined);
    setAttempt((a) => a + 1);
  }

  function exit() {
    if (!confirm(t("lesson.quitConfirm"))) return;
    stopSpeaking();
    finished.current = true;
    addStudyTime(elapsed());
    onExit();
  }

  // Count study time even when the learner navigates away mid-lesson.
  const addTimeRef = useRef(addStudyTime);
  addTimeRef.current = addStudyTime;
  useEffect(
    () => () => {
      stopSpeaking();
      if (!finished.current) {
        finished.current = true;
        addTimeRef.current(Math.round((Date.now() - started.current) / 1000));
      }
    },
    [],
  );

  // Enter = continue on teaching steps.
  useEffect(() => {
    if (!item || item.step.kind === "exercise") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat) return;
      // A focused button, link or field already handles Enter itself;
      // advancing here too would skip a step.
      const el = e.target as HTMLElement | null;
      if (el?.closest("button, a, input, textarea, select, [role=button]")) return;
      advance();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, advance]);

  if (!item) return null;
  const isEx = item.step.kind === "exercise";
  const exNumber = queue.slice(0, idx + 1).filter((q) => q.step.kind === "exercise").length;
  const exTotal = queue.filter((q) => q.step.kind === "exercise").length;

  return (
    <div className="min-h-dvh pb-44">
      <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/95 backdrop-blur">
        <div className="tile-band" aria-hidden />
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-3 sm:gap-4 sm:px-4">
          <button type="button" onClick={exit} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-surface-2" aria-label={t("lesson.quit")}>
            <X size={22} />
          </button>
          {canNavigate && (
            <div className="flex shrink-0 items-center">
              <button type="button" data-testid="nav-prev" onClick={() => goTo(idx - 1)} disabled={idx === 0} className="grid h-10 w-9 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent" aria-label={t("lesson.prev")} title={t("lesson.prev")}>
                <ChevronLeft size={24} className="rtl:rotate-180" />
              </button>
              {revisiting && (
                <button type="button" data-testid="nav-next" onClick={() => goTo(idx + 1)} className="grid h-10 w-9 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink" aria-label={t("lesson.next")} title={t("lesson.next")}>
                  <ChevronRight size={24} className="rtl:rotate-180" />
                </button>
              )}
            </div>
          )}
          <ProgressBar value={(Math.max(idx, furthest) + (status !== "idle" && !revisiting ? 1 : 0)) / total} className="h-4" tone="good" />
          <AnimatePresence>
            {combo >= 3 && mode !== "test" && (
              <motion.span key={combo} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold-soft px-2.5 py-1 text-sm font-extrabold text-gold-ink" aria-label={t("ex.combo", { n: combo })}>
                🔥 {combo}
              </motion.span>
            )}
          </AnimatePresence>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-muted">{mode === "test" ? t("tests.question", { a: exNumber, b: exTotal }) : `${idx + 1}/${total}`}</span>
        </div>
      </header>

      <main
        onPointerDownCapture={(e) => {
          if (user?.settings.sfx && status === "idle" && (e.target as HTMLElement).closest("[data-opt],[data-pair],[data-ex] button.tile3d")) sfxTap();
        }}
        className="paper mx-2 mt-3 max-w-3xl px-4 pb-8 pt-6 sm:mx-auto sm:mt-6 sm:px-6">
        {title && <h1 className="sr-only">{title}</h1>}
        <VoiceNotice compact />
        <AnimatePresence mode="wait">
          <motion.div key={`${item.key}-${attempt}`} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }}>
            {revisiting && isEx && item.step.kind === "exercise" && (
              <p data-testid="revisit-note" className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-cobalt-soft px-3 py-2 text-xs font-bold text-cobalt-ink">
                <span>↩ {t("lesson.reviewing")}</span>
                {item.step.ex.id in firstTry.current && (
                  <span className="font-semibold">
                    · {t("lesson.firstTry")}: {firstTry.current[item.step.ex.id] ? `✓ ${t("lesson.firstRight")}` : `✗ ${t("lesson.firstWrong")}`}
                    {given.current[item.step.ex.id] ? (
                      <>
                        {" "}
                        “<span lang="tr">{given.current[item.step.ex.id]}</span>”
                      </>
                    ) : null}
                  </span>
                )}
              </p>
            )}
            {item.recycled > 0 && isEx && status === "idle" && <p className="mb-3 inline-flex rounded-full bg-gold-soft px-3 py-1 text-xs font-bold text-gold-ink">↻ {t("ex.recycled")}</p>}
            {item.step.kind === "exercise" ? (
              <div data-ex={item.step.ex.id} data-kind={item.step.ex.kind}>
                <ExerciseView ex={item.step.ex} status={status} onAnswer={handleAnswer} reveal={reveal} />
              </div>
            ) : (
              <>
                <TeachView step={item.step} objectives={item.step.kind === "intro" ? objectives : undefined} />
                <div className="mt-8 flex justify-end">
                  <button type="button" className="btn-primary w-full px-10 sm:w-auto" onClick={advance}>
                    {idx === 0 && item.step.kind === "intro" ? t("lesson.letsGo") : t("common.continue")}
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {isEx && status !== "idle" && item.step.kind === "exercise" && (
        <FeedbackPanel ex={item.step.ex} correct={status === "correct"} info={info} combo={combo} onContinue={continueAfterFeedback} onRetry={status === "wrong" ? retry : undefined} />
      )}
    </div>
  );
}
