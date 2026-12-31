type Point = [number, number];
export type Segment = { k: "M" | "L"; to: Point } | { k: "C"; a: Point; b: Point; to: Point } | { k: "Z" };

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, A: 7, Z: 0 };

function arc(from: Point, args: number[], to: Point): Segment[] {
  const [rx0, ry0, turn, large, sweep] = args;
  const phi = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const [dx, dy] = [(from[0] - to[0]) / 2, (from[1] - to[1]) / 2];
  const [x1, y1] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  if (!rx0 || !ry0 || (!dx && !dy)) return [{ k: "L", to }];
  const grow = Math.max(1, Math.hypot(x1 / rx0, y1 / ry0));
  const [rx, ry] = [Math.abs(rx0) * grow, Math.abs(ry0) * grow];
  const below = (rx * y1) ** 2 + (ry * x1) ** 2;
  const side = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * ry) ** 2 - below) / below);
  const [cx1, cy1] = [(side * rx * y1) / ry, (-side * ry * x1) / rx];
  const center: Point = [cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2, sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2];
  const start = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
  let sweepBy = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - start;
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI;
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI;
  const count = Math.max(1, Math.ceil(Math.abs(sweepBy) / (Math.PI / 2) - 1e-6));
  const step = sweepBy / count;
  const pull = (4 / 3) * Math.tan(step / 4);
  const place = (x: number, y: number): Point => [center[0] + cos * rx * x - sin * ry * y, center[1] + sin * rx * x + cos * ry * y];
  return Array.from({ length: count }, (_, i): Segment => {
    const [p, q] = [start + step * i, start + step * (i + 1)];
    return {
      k: "C",
      a: place(Math.cos(p) - pull * Math.sin(p), Math.sin(p) + pull * Math.cos(p)),
      b: place(Math.cos(q) + pull * Math.sin(q), Math.sin(q) - pull * Math.cos(q)),
      to: i === count - 1 ? to : place(Math.cos(q), Math.sin(q)),
    };
  });
}

export function parsePath(d: string): Segment[] {
  const out: Segment[] = [];
  let at: Point = [0, 0];
  let begin: Point = [0, 0];
  let lastControl: Point | null = null;
  for (const [, letter, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const numbers = (rest.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
    const upper = letter.toUpperCase();
    const size = ARGS[upper];
    if (size === undefined || (size ? !numbers.length || numbers.length % size : numbers.length)) throw new Error(`読めない線: ${d}`);
    const relative = letter !== upper;
    for (let i = 0; i < Math.max(size ? numbers.length / size : 1, 1); i++) {
      const args = numbers.slice(i * size, (i + 1) * size);
      const base: Point = relative ? at : [0, 0];
      const point = (j: number): Point => [base[0] + args[j], base[1] + args[j + 1]];
      const from = at;
      let control: Point | null = null;
      switch (upper) {
        case "M":
          at = point(0);
          if (i === 0) begin = at;
          out.push({ k: i === 0 ? "M" : "L", to: at });
          break;
        case "L":
          at = point(0);
          out.push({ k: "L", to: at });
          break;
        case "H":
          at = [base[0] + args[0], from[1]];
          out.push({ k: "L", to: at });
          break;
        case "V":
          at = [from[0], base[1] + args[0]];
          out.push({ k: "L", to: at });
          break;
        case "C":
          control = point(2);
          at = point(4);
          out.push({ k: "C", a: point(0), b: control, to: at });
          break;
        case "S":
          control = point(0);
          at = point(2);
          out.push({ k: "C", a: lastControl ? [2 * from[0] - lastControl[0], 2 * from[1] - lastControl[1]] : from, b: control, to: at });
          break;
        case "A":
          at = point(5);
          out.push(...arc(from, args, at));
          break;
        case "Z":
          at = begin;
          out.push({ k: "Z" });
      }
      lastControl = control;
    }
  }
  return out;
}
