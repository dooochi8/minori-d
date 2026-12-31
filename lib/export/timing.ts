import { letterCount } from "@/lib/canvas/metrics";
import { LOOPS, MOTIONS, type MotionKey } from "@/lib/canvas/motion";
import type { Anim, El } from "@/lib/canvas/schema";
import type { Drawn } from "./shapes";
import { tag } from "./xml";

export type Cue = { target: Pick<Drawn, "id" | "build" | "filled">; an: Anim; el: El };

type Key = [at: number, value: string];
type Step = (ids: Ids, target: string) => string;
type Effect = {
  preset: number;
  kind: "entr" | "exit" | "emph" | "path";
  subtype?: number;
  delay: number;
  repeat?: number;
  perLetter?: number;
  steps: Step[];
};
type Ids = () => number;

const ms = (seconds: number) => Math.max(1, Math.round(seconds * 1000));
const VISIBILITY = "style.visibility";

const cue = (ids: Ids, attrs: Record<string, string | number>, delay?: number) =>
  tag("p:cTn", { id: ids(), ...attrs }, delay === undefined ? "" : tag("p:stCondLst", {}, tag("p:cond", { delay })));
const behavior = (time: string, target: string, ...attributes: string[]) =>
  tag("p:cBhvr", {}, time, target, attributes.length ? tag("p:attrNameLst", {}, ...attributes.map((a) => tag("p:attrName", {}, a))) : "");

const visible = (to: "visible" | "hidden", delay = 0): Step => (ids, target) =>
  tag("p:set", {}, behavior(cue(ids, { dur: 1, fill: "hold" }, delay), target, VISIBILITY), tag("p:to", {}, tag("p:strVal", { val: to })));

const filter = (transition: "in" | "out", name: string, dur: number): Step => (ids, target) =>
  tag("p:animEffect", { transition, filter: name }, behavior(cue(ids, { dur }), target));

const glide = (attribute: "ppt_x" | "ppt_y" | "ppt_w" | "ppt_h", keys: Key[], dur: number): Step => (ids, target) =>
  tag(
    "p:anim",
    { calcmode: "lin", valueType: "num" },
    behavior(cue(ids, { dur, fill: "hold" }), target, attribute),
    tag("p:tavLst", {}, ...keys.map(([at, value]) => tag("p:tav", { tm: at * 1000 }, tag("p:val", {}, tag("p:strVal", { val: value }))))),
  );

const spin = (by: number, dur: number, delay = 0): Step => (ids, target) =>
  tag("p:animRot", { by: Math.round(by * 60000) }, behavior(cue(ids, { dur, fill: "hold" }, delay), target, "r"));

const travel = (path: string, dur: number): Step => (ids, target) =>
  tag("p:animMotion", { origin: "layout", path, pathEditMode: "relative", ptsTypes: "" }, behavior(cue(ids, { dur, fill: "hold" }), target, "ppt_x", "ppt_y"));

const swell = (ratio: number, dur: number): Step => (ids, target) =>
  tag("p:animScale", {}, behavior(cue(ids, { dur, autoRev: 1, fill: "hold" }), target), tag("p:by", { x: Math.round(ratio * 100000), y: Math.round(ratio * 100000) }));

const from = (attribute: "ppt_x" | "ppt_y", offset: number, dur: number) =>
  glide(attribute, [[0, `#${attribute}${offset < 0 ? "-" : "+"}${Math.abs(offset).toFixed(4)}`], [100, `#${attribute}`]], dur);
const scaled = (keys: [number, number][], dur: number) =>
  (["ppt_w", "ppt_h"] as const).map((a) => glide(a, keys.map(([at, f]): Key => [at, f === 1 ? `#${a}` : `#${a}*${f}`]), dur));

const enter = (preset: number, an: Anim, steps: Step[], more: Partial<Effect> = {}): Effect => ({
  preset, kind: "entr", delay: an.d, steps: [visible("visible"), ...steps], ...more,
});
const fade = (an: Anim, seconds = an.t) => enter(10, an, [filter("in", "fade", ms(seconds))]);
const leave = (delay: number, seconds: number): Effect => ({
  preset: 10, kind: "exit", delay, steps: [filter("out", "fade", ms(seconds)), visible("hidden", ms(seconds) - 1)],
});
const loop = (an: Anim, preset: number, kind: "emph" | "path", steps: (dur: number) => Step[]): Effect[] => {
  const motion = MOTIONS[an.k];
  const length = "loop" in motion ? motion.loop : 2;
  return [fade(an), { preset, kind, delay: an.d + an.t, repeat: LOOPS * 1000, steps: steps(ms(length)) }];
};

const px = (n: number, whole: number) => (n / whole).toFixed(4);

function drawIn(el: El, an: Anim): Effect {
  if (el.t === "ring") return enter(21, an, [filter("in", "wheel(1)", ms(an.t))], { subtype: 1 });
  return el.t === "chart" && el.kind === "bar" ? wipe(an, "down", 4) : wipe(an, "left", 8);
}
const wipe = (an: Anim, side: "left" | "down", subtype: number) =>
  enter(22, an, [filter("in", `wipe(${side})`, ms(an.t))], { subtype });

const EFFECTS: Record<MotionKey, (an: Anim, el: El) => Effect[]> = {
  fade: (an) => [fade(an)],
  up: (an) => [enter(42, an, [filter("in", "fade", ms(an.t)), from("ppt_y", 24 / 720, ms(an.t))])],
  down: (an) => [enter(47, an, [filter("in", "fade", ms(an.t)), from("ppt_y", -24 / 720, ms(an.t))])],
  left: (an) => [enter(2, an, [filter("in", "fade", ms(an.t)), from("ppt_x", -60 / 1280, ms(an.t))], { subtype: 8 })],
  right: (an) => [enter(2, an, [filter("in", "fade", ms(an.t)), from("ppt_x", 60 / 1280, ms(an.t))], { subtype: 2 })],
  zoom: (an) => [enter(53, an, [...scaled([[0, 0.85], [100, 1]], ms(an.t)), filter("in", "fade", ms(an.t))], { subtype: 16 })],
  pop: (an) => [enter(53, an, [...scaled([[0, 0.5], [65, 1.1], [100, 1]], ms(an.t)), filter("in", "fade", ms(an.t * 0.65))], { subtype: 16 })],
  wipe: (an) => [wipe(an, "left", 8)],
  rise: (an) => [wipe(an, "down", 4)],
  type: (an, el) => [enter(1, an, [], { perLetter: ms(an.t / letterCount(el)) })],
  chars: (an, el) => [enter(10, an, [filter("in", "fade", 450)], { perLetter: ms(an.t / letterCount(el)) })],
  mark: (an) => [fade(an, 0.4)],
  count: (an) => [fade(an, 0.4)],
  slot: (an) => [fade(an, 0.4)],
  draw: (an, el) => [drawIn(el, an)],
  bounce: (an) => [
    enter(26, an, [
      filter("in", "fade", ms(an.t / 2)),
      glide("ppt_y", [[0, "#ppt_y+0.0889"], [50, "#ppt_y-0.0222"], [72, "#ppt_y+0.0111"], [88, "#ppt_y-0.0042"], [100, "#ppt_y"]], ms(an.t)),
    ]),
  ],
  blur: (an) => [fade(an)],
  flip: (an) => [enter(53, an, [glide("ppt_h", [[0, "#ppt_h*0.26"], [100, "#ppt_h"]], ms(an.t)), filter("in", "fade", ms(an.t))], { subtype: 16 })],
  rotate: (an) => [enter(31, an, [...scaled([[0, 0.9], [100, 1]], ms(an.t)), spin(-14, 1), spin(14, ms(an.t)), filter("in", "fade", ms(an.t))])],
  float: (an) => loop(an, 0, "path", (dur) => [travel(`M 0 0 L 0 ${px(-14, 720)} L 0 0`, dur)]),
  pulse: (an) => loop(an, 6, "emph", (dur) => [swell(1.06, dur / 2)]),
  swing: (an) => loop(an, 32, "emph", (dur) => [spin(4, dur / 4), spin(-8, dur / 2, dur / 4), spin(4, dur / 4, (dur * 3) / 4)]),
  shake: (an) => loop(an, 0, "path", (dur) => [travel(`M 0 0 L ${px(-7, 1280)} 0 L ${px(7, 1280)} 0 L ${px(-7, 1280)} 0 L ${px(7, 1280)} 0 L 0 0`, dur)]),
  ken: (an) => [fade(an)],
  spot: () => [],
  hold: (an) => [fade(an, an.t * 0.12), leave(an.d + an.t * 0.88, an.t * 0.12)],
  move: (an) => {
    const start = `${px(an.fx ?? -200, 1280)} ${px(an.fy ?? 160, 720)}`;
    const wait: Effect[] = an.d > 0 ? [{ preset: 0, kind: "path", delay: 0, steps: [travel(`M ${start} L ${start}`, ms(an.d))] }] : [];
    return [enter(1, { ...an, d: 0 }, []), ...wait, { preset: 0, kind: "path", delay: an.d, steps: [travel(`M ${start} L 0 0`, ms(an.t))] }];
  },
  ripple: (an) => [
    enter(53, an, [...scaled([[0, 0.2], [100, 1]], ms(an.t)), filter("in", "fade", ms(an.t * 0.1))], { subtype: 16 }),
    leave(an.d + an.t * 0.3, an.t * 0.7),
  ],
};

export function timing(cues: Cue[]): string {
  let last = 0;
  const ids: Ids = () => ++last;
  const [root, main, click, together] = [ids(), ids(), ids(), ids()];
  const builds: string[] = [];
  const effects = [...cues].sort((a, b) => a.an.d - b.an.d).flatMap(({ target, an, el }) =>
    EFFECTS[an.k](an, el).map((effect, i) => {
      const spid = target.id;
      const grpId = target.build ? i : undefined;
      if (target.build === "text") builds.push(tag("p:bldP", { spid, grpId: i, animBg: target.filled || undefined }));
      if (target.build === "chart") builds.push(tag("p:bldGraphic", { spid, grpId: i }, tag("p:bldAsOne")));
      const id = ids();
      const at = tag("p:tgtEl", {}, tag("p:spTgt", { spid }));
      return tag(
        "p:par",
        {},
        tag(
          "p:cTn",
          { id, presetID: effect.preset, presetClass: effect.kind, presetSubtype: effect.subtype ?? 0, repeatCount: effect.repeat, fill: "hold", grpId, nodeType: "withEffect" },
          tag("p:stCondLst", {}, tag("p:cond", { delay: Math.round(effect.delay * 1000) })),
          effect.perLetter ? tag("p:iterate", { type: "lt" }, tag("p:tmAbs", { val: effect.perLetter })) : "",
          tag("p:childTnLst", {}, ...effect.steps.map((step) => step(ids, at))),
        ),
      );
    }),
  );
  if (!effects.length) return "";
  const slideCue = (event: "onPrev" | "onNext") => tag("p:cond", { evt: event, delay: 0 }, tag("p:tgtEl", {}, tag("p:sldTgt")));
  const inner = tag("p:par", {}, tag("p:cTn", { id: together, fill: "hold" }, tag("p:stCondLst", {}, tag("p:cond", { delay: 0 })), tag("p:childTnLst", {}, ...effects)));
  const start = tag(
    "p:par",
    {},
    tag(
      "p:cTn",
      { id: click, fill: "hold" },
      tag("p:stCondLst", {}, tag("p:cond", { delay: "indefinite" }), tag("p:cond", { evt: "onBegin", delay: 0 }, tag("p:tn", { val: main }))),
      tag("p:childTnLst", {}, inner),
    ),
  );
  const sequence = tag(
    "p:seq",
    { concurrent: true, nextAc: "seek" },
    tag("p:cTn", { id: main, dur: "indefinite", nodeType: "mainSeq" }, tag("p:childTnLst", {}, start)),
    tag("p:prevCondLst", {}, slideCue("onPrev")),
    tag("p:nextCondLst", {}, slideCue("onNext")),
  );
  return tag(
    "p:timing",
    {},
    tag("p:tnLst", {}, tag("p:par", {}, tag("p:cTn", { id: root, dur: "indefinite", restart: "never", nodeType: "tmRoot" }, tag("p:childTnLst", {}, sequence)))),
    builds.length ? tag("p:bldLst", {}, ...builds) : "",
  );
}
