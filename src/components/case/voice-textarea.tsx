"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import { appendSpoken } from "../../lib/speech-text";
import { FIELD } from "./action-ui";

/** Minimal shapes for the browser's Web Speech API (not in the default TypeScript DOM types). */
interface SpeechAlt { transcript: string }
interface SpeechResult { isFinal: boolean; 0: SpeechAlt }
interface SpeechEvent { resultIndex: number; results: ArrayLike<SpeechResult> }
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognizerCtor = new () => Recognizer;

function recognizerCtor(): RecognizerCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access was blocked. Allow it in the browser address bar, or type instead.",
  "service-not-allowed": "Microphone access was blocked. Allow it in the browser address bar, or type instead.",
  "no-speech": "No speech was heard. Try again.",
  "audio-capture": "No microphone was found. Type instead.",
  network: "The browser's speech service could not be reached. Type instead.",
};

/**
 * A textarea with an optional "Speak instead of typing" button (browser speech recognition, English India).
 * Spoken text is only added to the box. Nothing is saved or submitted until the person presses the form's own button.
 * Where the browser has no speech recognition the button is not shown and this is an ordinary textarea.
 */
export function VoiceTextarea({
  id,
  value,
  onValueChange,
  rows,
  className,
}: {
  id: string;
  value: string;
  onValueChange: (next: string) => void;
  rows?: number;
  className?: string;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const valueRef = useRef(value);
  const recRef = useRef<Recognizer | null>(null);
  valueRef.current = value;

  useEffect(() => {
    setSupported(recognizerCtor() !== null);
    return () => recRef.current?.stop();
  }, []);

  function toggle() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const Ctor = recognizerCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          valueRef.current = appendSpoken(valueRef.current, r[0].transcript);
          onValueChange(valueRef.current);
        }
      }
    };
    rec.onerror = (e) => setNote(ERRORS[e.error] ?? "Voice typing stopped. Type instead.");
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setNote(null);
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      setNote("Voice typing could not start. Type instead.");
    }
  }

  return (
    <div className="space-y-2">
      <textarea id={id} rows={rows} className={className ?? FIELD} value={value} onChange={(e) => onValueChange(e.target.value)} />
      {supported ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={toggle}>
            {listening ? "Stop listening" : "Speak instead of typing"}
          </Button>
          <span role="status" className="text-[13px] text-muted-foreground">
            {listening
              ? "Listening… speak now. Check the text before you save."
              : (note ?? "Your browser turns speech into text, and may send the audio to its maker. Synthetic data only.")}
          </span>
        </div>
      ) : null}
    </div>
  );
}
