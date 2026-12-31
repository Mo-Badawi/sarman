"use client";
import { sfxCorrect, sfxFanfare, sfxWrong } from "./sfx";

/**
 * Audio services.
 *
 * Pronunciation uses the browser's Web Speech API with a Turkish (tr-TR) voice.
 * Quality depends on the voices installed on the learner's device; we detect
 * whether a Turkish voice exists and tell the learner honestly if it doesn't.
 *
 * Future integration: swap `speak()` for pre-recorded native-speaker audio or a
 * cloud neural TTS by implementing the same function signature (see README).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export const ttsSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

let cachedVoices: SpeechSynthesisVoice[] = [];
const listeners = new Set<() => void>();

function loadVoices() {
  if (!ttsSupported()) return;
  cachedVoices = window.speechSynthesis.getVoices();
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined" && ttsSupported()) {
  loadVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
  // Safari never fires "voiceschanged" and fills the list a moment after load.
  [300, 1200, 3000].forEach((ms) => setTimeout(() => !cachedVoices.length && loadVoices(), ms));
}

export function turkishVoices(): SpeechSynthesisVoice[] {
  if (!cachedVoices.length && ttsSupported()) cachedVoices = window.speechSynthesis.getVoices();
  return cachedVoices.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("tr"));
}

export function useTurkishVoices(): { voices: SpeechSynthesisVoice[]; ready: boolean; supported: boolean } {
  const voices = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => cachedVoices,
    () => cachedVoices,
  );
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadVoices();
    // iPhones can take a few seconds to list their voices: don't warn too early.
    const t = setTimeout(() => setReady(true), 3500);
    return () => clearTimeout(t);
  }, []);
  return {
    voices: voices.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("tr")),
    ready: ready || voices.length > 0,
    supported: ttsSupported(),
  };
}

export interface SpeakOptions {
  rate?: number;
  voiceURI?: string;
  onEnd?: () => void;
}

export function speak(text: string, opts: SpeakOptions = {}): void {
  if (!ttsSupported()) {
    opts.onEnd?.();
    return;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "tr-TR";
  u.rate = opts.rate ?? 0.9;
  const voices = turkishVoices();
  const chosen = voices.find((v) => v.voiceURI === opts.voiceURI) ?? voices.find((v) => /google|natural|neural|premium|enhanced/i.test(v.name)) ?? voices[0];
  if (chosen) u.voice = chosen;
  u.onend = () => opts.onEnd?.();
  u.onerror = () => opts.onEnd?.();
  synth.speak(u);
}

export function stopSpeaking() {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

/* ───────────────────────── Speech recognition ───────────────────────── */

type RecAlt = { transcript: string; confidence: number };
type RecResult = ArrayLike<RecAlt> & { isFinal?: boolean };
type RecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex?: number; results: ArrayLike<RecResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function getRecognition(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Why recognition failed, in words the UI can explain:
 * - denied: the microphone (or, on iPhone home-screen apps, speech recognition itself) was refused
 * - noMic: no microphone, or it is busy (e.g. a recording is still running)
 * - network: the browser's recognition service could not be reached
 * - nothing: no speech was heard
 * - unsupported: no recognition in this browser
 */
export type RecognitionError = "denied" | "noMic" | "network" | "nothing" | "unsupported" | "aborted";

export function recognitionError(code: string): RecognitionError {
  if (code === "not-allowed" || code === "service-not-allowed") return "denied";
  if (code === "audio-capture") return "noMic";
  if (code === "network") return "network";
  if (code === "aborted") return "aborted";
  if (code === "unsupported" || code === "language-not-supported") return "unsupported";
  return "nothing";
}

/**
 * Listen for one utterance.
 * - interim results are reported as they arrive (live transcript)
 * - every alternative of every result is collected, so the best match can be picked
 * - if the browser ends without a "final" result (iOS Safari often does),
 *   the last interim transcript is used instead of reporting "nothing heard"
 * - a safety timeout stops listening, so the button never stays stuck on "Listening…"
 */
export function recognizeOnce(
  lang = "tr-TR",
  opts: { onInterim?: (text: string) => void; maxMs?: number } = {},
): { promise: Promise<string[]>; stop: () => void; abort: () => void } {
  const Ctor = getRecognition();
  if (!Ctor) return { promise: Promise.reject(new Error("unsupported")), stop: () => {}, abort: () => {} };
  let rec: InstanceType<RecognitionCtor>;
  try {
    rec = new Ctor();
  } catch {
    return { promise: Promise.reject(new Error("unsupported")), stop: () => {}, abort: () => {} };
  }
  rec.lang = lang;
  rec.interimResults = true;
  rec.maxAlternatives = 5;
  rec.continuous = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let aborted = false;
  const promise = new Promise<string[]>((resolve, reject) => {
    let settled = false;
    const finals: string[] = [];
    let interim = "";
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    rec.onresult = (e) => {
      const results = Array.from(e.results ?? []);
      // Whole utterance so far, best alternative of each piece.
      interim = results.map((r) => r[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
      if (interim) opts.onInterim?.(interim);
      const allFinal = results.length > 0 && results.every((r) => r.isFinal !== false);
      if (allFinal) {
        finals.length = 0;
        if (results.length === 1) for (const a of Array.from(results[0])) finals.push(a.transcript.trim());
        else finals.push(interim);
        if (!finals.includes(interim) && interim) finals.push(interim);
      }
    };
    rec.onerror = (e) => {
      // Something was heard already: use it rather than an error.
      if (e.error === "no-speech" || e.error === "aborted") {
        if (aborted) return settle(() => reject(new Error("aborted")));
        const got = finals.length ? finals : interim ? [interim] : [];
        return settle(() => (got.length ? resolve(got) : reject(new Error("no-speech"))));
      }
      settle(() => reject(new Error(e.error || "error")));
    };
    rec.onend = () => {
      if (aborted) return settle(() => reject(new Error("aborted")));
      const got = (finals.length ? finals : interim ? [interim] : []).filter(Boolean);
      settle(() => resolve(got));
    };
    try {
      rec.start();
    } catch (err) {
      settle(() => reject(new Error((err as Error)?.name === "NotAllowedError" ? "not-allowed" : "audio-capture")));
    }
    timer = setTimeout(() => {
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
      // If the browser never fires onend, finish anyway.
      setTimeout(() => {
        const got = finals.length ? finals : interim ? [interim] : [];
        settle(() => resolve(got));
      }, 1500);
    }, opts.maxMs ?? 9000);
  });
  return {
    promise,
    stop: () => {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    },
    abort: () => {
      aborted = true;
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
    },
  };
}

/* ───────────────────────── Recording (MediaRecorder) ───────────────────────── */

export type RecorderState = "idle" | "recording" | "ready" | "denied" | "unsupported";

export function useRecorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [url, setUrl] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  const stream = useRef<MediaStream | null>(null);
  // Release the microphone and the recording if the component goes away mid-recording.
  useEffect(
    () => () => {
      if (rec.current && rec.current.state !== "inactive") {
        rec.current.onstop = null;
        rec.current.stop();
      }
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  async function start() {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setState("unsupported");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const mr = new MediaRecorder(media);
      chunks.current = [];
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      mr.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        stream.current = null;
        const blob = new Blob(chunks.current, { type: mr.mimeType || "audio/webm" });
        setUrl(URL.createObjectURL(blob));
        setState("ready");
      };
      rec.current = mr;
      mr.start();
      setState("recording");
    } catch {
      setState("denied");
    }
  }

  function stop() {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }

  function play() {
    if (url) void new Audio(url).play();
  }

  return { state, url, start, stop, play };
}

/* ───────────────────────── Feedback sounds ───────────────────────── */

export function chime(kind: "good" | "bad" | "level") {
  if (kind === "good") sfxCorrect();
  else if (kind === "bad") sfxWrong();
  else sfxFanfare();
}
