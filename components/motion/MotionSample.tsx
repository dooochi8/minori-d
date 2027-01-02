"use client";

import { useMemo } from "react";
import type { MotionKey } from "@/lib/canvas/motion";
import { motionSample, SAMPLE_SIZE } from "@/lib/canvas/samples";
import type { Theme } from "@/lib/canvas/schema";
import { MotionPlayer } from "./MotionPlayer";

export function MotionSample({ kind, theme, playing }: { kind: MotionKey; theme: Theme; playing: boolean }) {
  const els = useMemo(() => motionSample(kind), [kind]);
  return <MotionPlayer els={els} theme={theme} size={SAMPLE_SIZE} playing={playing} />;
}
