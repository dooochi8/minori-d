"use client";

import { useMemo } from "react";
import { playingTime, type MotionKey } from "@/lib/canvas/motion";
import { renderCard } from "@/lib/canvas/render";
import { motionSample, SAMPLE_SIZE } from "@/lib/canvas/samples";
import type { Theme } from "@/lib/canvas/schema";
import { MotionPlayer } from "./MotionPlayer";

export function MotionSample({ kind, theme, playing }: { kind: MotionKey; theme: Theme; playing: boolean }) {
  const els = useMemo(() => motionSample(kind), [kind]);
  const html = useMemo(() => renderCard(els, theme, SAMPLE_SIZE), [els, theme]);
  return <MotionPlayer html={html} seconds={playingTime(els)} size={SAMPLE_SIZE} playing={playing} />;
}
