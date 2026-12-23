import type { Frame, LayoutCell, TextSlot } from "../types";
import { FONT_STACKS } from "../config/frames";
import { roundedRect } from "./canvas";

// 프레임 장식. 좌표계는 조각(tile) 기준(0,0 = 조각 좌상단), 단위는 300dpi px.
//
// 프레임마다 두 번 그릴 기회를 줍니다:
//   tile — 사진을 얹기 전, 바탕 장식
//   cell — 사진 한 칸을 그린 직후, 사진 위·둘레 장식
// 사진이 인화물의 대부분을 차지하므로, 칸을 어떻게 두르느냐가 개성을 가장 크게 좌우합니다.
// (바탕색만 바꾸면 어떤 프레임이든 구조가 똑같아 보입니다.)

type Tile = { w: number; h: number };
type Rect = { x: number; y: number; w: number; h: number };

/** 장식이 비켜 가야 할 자리들(로고·행사 태그 등). 없으면 빈 배열. */
export type Reserved = Rect[];

/**
 * 이름 말고 나머지 글자들이 찍힐 자리 — 글자를 피해 장식을 놓을 때 씁니다.
 * boxes 는 **이번 인화에 실제로 찍히는 글자들의 상자**(이름·영문 문구·아래 문구·날짜 도장,
 * 고정 문구)입니다. 자리(slot)는 "최대 폭"만 알려 주지만 boxes 는 글자 길이까지 반영하므로,
 * 짧은 글자 양옆의 빈 곳에는 장식을 두고 글자 바로 위는 비켜 갈 수 있습니다.
 */
export type TextSlots = { tagline: TextSlot; caption: TextSlot; stamp: TextSlot; boxes: Rect[] };

/** 고정 문구(Frame.lettering)가 실제로 놓인 자리. 문구 둘레를 꾸미는 프레임이 받습니다. */
export type LetteringBoxes = {
  /** 주제 글자가 차지한 상자 */
  main: Rect;
  /** 주제에게 주어졌던 자리 전체(글자 양옆에 남은 폭을 잴 때) */
  mainArea: Rect;
  mainSize: number;
  lead: Rect | null;
  /** 들머리의 줄마다 상자(밑줄처럼 줄 폭을 따라가는 장식용) */
  leadLines: Rect[];
  leadSize: number;
  /** 주제 바로 아래 장식 줄 자리. 자리가 모자라 포기했으면 null. */
  ornament: Rect | null;
};

type Painter = {
  /** 장식이 조각의 좌우 가장자리에서 차지하는 폭 — 글자가 그 띠로 들어가지 않게 합성기가 폭을 좁힙니다. */
  inset?: (tile: Tile) => number;
  /** cells 는 사진이 덮을 자리 — 장식을 그쪽에 몰아 두면 안 보이므로 여백을 노리는 데 씁니다. */
  tile: (
    context: CanvasRenderingContext2D,
    frame: Frame,
    tile: Tile,
    title: TextSlot,
    cells: LayoutCell[],
    reserved: Reserved,
    slots: TextSlots | null,
  ) => void;
  cell?: (
    context: CanvasRenderingContext2D,
    frame: Frame,
    cell: LayoutCell,
    index: number,
    tile: Tile,
    /** 이 레이아웃의 사진 칸 수 — 단컷과 4컷을 다르게 꾸밀 때 씁니다. */
    count: number,
    /** 글자가 찍히는 자리들 — 사진 밖으로 삐져나오는 장식(테이프 등)이 글자를 덮지 않게. */
    zones: Rect[],
    /** 이 레이아웃의 사진 칸 전부 — 이웃 칸과 장식이 겹치지 않게 맞출 때 씁니다. */
    cells: LayoutCell[],
  ) => void;
  /** 고정 문구를 쓰기 직전. 문구 밑줄·아래 한 줄·양옆 장식을 그립니다(글자가 그 위에 얹힙니다). */
  lettering?: (
    context: CanvasRenderingContext2D,
    frame: Frame,
    tile: Tile,
    boxes: LetteringBoxes,
  ) => void;
};

// 같은 사진이면 항상 같은 장식이 나오도록 좌표 기반 의사난수를 씁니다(Math.random 미사용).
const rand = (seed: number) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
};

const clampTo = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// ── 글자와 인화 가장자리를 비켜 가는 공용 도구 ────────────────────────
// 장식이 글자를 가로지르면 취소선·얼룩처럼 보이고, 인화지 가장자리의 가는 선은 프린터가
// 한쪽만 잘라내 버립니다. 프레임마다 따로 조심하지 않도록 그 판단을 여기 한곳에 모았습니다.

/**
 * 여백 없는 인화에서 프린터가 잘라내는 가장자리(2~3mm ≈ 24~35px)보다 넉넉한 안전 거리.
 * 꼭 보여야 하는 선·딱지는 이 안쪽에 둡니다. (바탕 무늬·실루엣처럼 잘려도 티 안 나는 것은 괜찮습니다.)
 */
const PRINT_EDGE = 52;

/** 글자가 실제로 찍히는 자리들(이름·문구·도장·로고) — 장식이 비켜 가야 하는 곳. */
const zonesOf = (slots: TextSlots | null, reserved: Reserved): Rect[] => [
  ...(slots?.boxes ?? []),
  ...reserved,
];

/** 점이 자리들 중 하나에 (pad 만큼 부풀린 범위로) 들어가는지 */
const hits = (zones: Rect[], x: number, y: number, pad = 0) =>
  zones.some(
    (r) => x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad,
  );

/** 상자가 자리들 중 하나와 겹치는지 */
const overlaps = (zones: Rect[], x: number, y: number, w: number, h: number) =>
  zones.some((r) => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y);

/** 글자를 왼쪽 기둥에 모으는 모양(가로 4컷 띠)인지 — 사진이 오른쪽으로 밀려 있습니다. */
const isColumn = (tile: Tile, cells: LayoutCell[]) =>
  Math.min(...cells.map((cell) => cell.x)) > tile.w * 0.15;

/** 사진이 조각 가장자리에서 떨어진 최소 거리 */
const photoMargin = (tile: Tile, cells: LayoutCell[]) =>
  Math.min(
    ...cells.map((cell) =>
      Math.min(cell.x, cell.y, tile.w - cell.x - cell.w, tile.h - cell.y - cell.h),
    ),
  );

/**
 * 조각 둘레에 긋는 가는 테두리의 자리(가장자리에서의 거리). 테두리는 인화 안전선 안쪽이면서
 * 사진과도 떨어져 있어야 합니다. 그럴 자리가 없으면 null — 세로 4컷·가로 4컷 띠처럼 사진이
 * 가장자리까지 차는 모양에서는 테두리가 인화 때 한두 변만 잘려 나가 오히려 지저분해지므로
 * 아예 긋지 않고, 사진 윤곽 장식에 개성을 맡깁니다.
 */
const borderInset = (tile: Tile, cells: LayoutCell[]): number | null =>
  photoMargin(tile, cells) - PRINT_EDGE >= 14 ? PRINT_EDGE : null;

/**
 * 흩뿌리는 장식 한 점의 자리. 처음 뽑은 자리가 글자와 겹치면 글자도 사진도 없는 빈 여백으로
 * 옮기고, 끝내 자리가 없으면 null(그리지 않음)입니다.
 * 처음 자리가 사진 밑이면 그대로 둡니다 — 어차피 사진에 가리고, 가장자리로 살짝 삐져나온
 * 조각은 사진을 얹어 둔 것처럼 자연스럽습니다. 그래서 글자와 안 겹치던 장식은 전과 같은 자리에 나옵니다.
 * margin 은 가장자리에서 띄울 비율(0~0.5).
 */
function freeSpot(
  tile: Tile,
  cells: LayoutCell[],
  zones: Rect[],
  seedX: number,
  seedY: number,
  pad: number,
  margin = 0,
): [number, number] | null {
  const at = (sx: number, sy: number): [number, number] => [
    tile.w * (margin + rand(sx) * (1 - margin * 2)),
    tile.h * (margin + rand(sy) * (1 - margin * 2)),
  ];
  const first = at(seedX, seedY);
  if (!hits(zones, first[0], first[1], pad)) return first;
  for (let k = 1; k <= 30; k += 1) {
    const next = at(seedX * 1.7 + k * 37.31, seedY * 2.3 + k * 91.17);
    if (!hits(zones, next[0], next[1], pad) && !hits(cells, next[0], next[1], pad * 0.6)) {
      return next;
    }
  }
  return null;
}

/**
 * 이름 아래에 긋는 선(괘선·물결)의 y 자리. 이름과 그 아래 글자 사이가 넉넉하면 그 사이에,
 * 좁으면 아래 글자 밑(첫 사진 위)으로 내립니다. 어디에도 자리가 없으면 null —
 * 글자를 가로지르는 선은 취소선처럼 보이므로 긋지 않는 편이 낫습니다.
 * half = 선의 반쪽 길이, need = 선이 차지하는 높이(위아래 숨 쉴 틈 포함).
 */
function ruleBelowTitle(
  title: TextSlot,
  zones: Rect[],
  cells: LayoutCell[],
  half: number,
  need: number,
): number | null {
  const x0 = title.x - half;
  const x1 = title.x + half;
  const own = zones.find(
    (z) => title.x >= z.x && title.x <= z.x + z.w && title.y >= z.y && title.y <= z.y + z.h,
  );
  let cursor = own ? own.y + own.h : title.y + title.size * 0.56;
  const across = (r: Rect) => r.x < x1 && r.x + r.w > x0;
  const below = [
    ...zones
      .filter((z) => z !== own && across(z) && z.y + z.h > cursor)
      .map((z) => ({ top: z.y, bottom: z.y + z.h, photo: false })),
    ...cells
      .filter((cell) => across(cell) && cell.y + cell.h > cursor)
      .map((cell) => ({ top: cell.y, bottom: cell.y + cell.h, photo: true })),
  ].sort((a, b) => a.top - b.top);
  for (const block of below) {
    const gap = block.top - cursor;
    if (gap >= need) return cursor + Math.min(gap / 2, need * 0.75);
    if (block.photo) return null;
    cursor = Math.max(cursor, block.bottom);
  }
  return cursor + need * 0.75;
}

/**
 * 발치에 가로로 긋는 물결이 들어갈 자리. 글자(문구·날짜 도장) 아래의 빈 띠부터 찾고, 띠가 얕으면
 * 물결 높이를 줄여 맞춥니다(원래의 45% 아래로 납작해질 바에는 그 위 띠를 봅니다). 없으면 null.
 * 글자 기둥 모양(가로 4컷 띠)에서는 기둥 안, 날짜 도장 아래에 짧게 긋습니다.
 * amplitude 는 wave() 에 넘기는 값(눈에 보이는 높이는 그 절반씩 위아래)입니다.
 */
function footWave(
  tile: Tile,
  cells: LayoutCell[],
  zones: Rect[],
  title: TextSlot,
  amplitude: number,
  lineWidth: number,
): { x0: number; x1: number; y: number; amplitude: number; cycles: number } | null {
  const column = isColumn(tile, cells);
  const half = (title.maxWidth ?? tile.w * 0.14) * 0.42;
  const x0 = column ? title.x - half : tile.w * 0.08;
  const x1 = column ? title.x + half : tile.w * 0.92;
  const top = column ? title.y : Math.max(...cells.map((cell) => cell.y + cell.h)) + 8;
  const bottom = tile.h - PRINT_EDGE;
  const blocks = zones
    .filter((z) => z.x < x1 && z.x + z.w > x0 && z.y + z.h > top && z.y < bottom)
    .sort((a, b) => a.y - b.y);
  const gaps: [number, number][] = [];
  let cursor = top;
  for (const z of blocks) {
    if (z.y > cursor) gaps.push([cursor, z.y]);
    cursor = Math.max(cursor, z.y + z.h);
  }
  if (bottom > cursor) gaps.push([cursor, bottom]);
  const breath = 8;
  for (let i = gaps.length - 1; i >= 0; i -= 1) {
    const [a, b] = gaps[i];
    const fit = Math.min(amplitude, b - a - lineWidth - breath * 2);
    if (fit >= amplitude * 0.45) {
      // 띠가 깊어도 한가운데로 내려가지 않게, 위쪽 글자 가까이에 붙여 둡니다.
      const y = a + Math.min((b - a) / 2, fit / 2 + lineWidth / 2 + breath * 1.6);
      return { x0, x1, y, amplitude: fit, cycles: column ? 3 : 5 };
    }
  }
  return null;
}

/**
 * 머리글(이름·영문 문구) 양옆의 빈 자리. 달·유성처럼 "하나뿐인" 장식을 사진에 가리지도,
 * 글자와 겹치지도 않게 둘 때 씁니다. 글자 기둥 모양(가로 4컷 띠)에서는 이름 위쪽 빈 자리를
 * 좌우로 나눠 돌려줍니다. 자리가 없으면(이름이 아주 길면) null.
 */
function headRoom(
  tile: Tile,
  cells: LayoutCell[],
  zones: Rect[],
  title: TextSlot,
): { left: Rect | null; right: Rect | null } {
  const edge = PRINT_EDGE * 0.8;
  const usable = (r: Rect) => (r.w > 20 && r.h > 20 ? r : null);
  if (isColumn(tile, cells)) {
    const half = (title.maxWidth ?? tile.w * 0.14) / 2;
    const own = zones.filter((z) => z.x < title.x + half && z.x + z.w > title.x - half);
    const y = PRINT_EDGE;
    const h = Math.min(title.y - title.size * 0.6, ...own.map((z) => z.y)) - 8 - y;
    const x0 = Math.max(edge, title.x - half);
    const x1 = title.x + half;
    const mid = (x0 + x1) / 2;
    return {
      left: usable({ x: x0, y, w: mid - x0, h }),
      right: usable({ x: mid, y, w: x1 - mid, h }),
    };
  }
  const top = Math.min(...cells.map((cell) => cell.y));
  const head = zones.filter((z) => z.y < top);
  const left = Math.min(tile.w / 2, ...head.map((z) => z.x)) - 12;
  const right = Math.max(tile.w / 2, ...head.map((z) => z.x + z.w)) + 12;
  const y = PRINT_EDGE;
  const h = top - 8 - y;
  return {
    left: usable({ x: edge, y, w: left - edge, h }),
    right: usable({ x: right, y, w: tile.w - edge - right, h }),
  };
}

/** 3차 베지어 곡선 위의 점들(꺾은선으로 그어 글자 자리를 건너뛸 때 씁니다). */
function cubicPoints(
  p0: [number, number],
  c1: [number, number],
  c2: [number, number],
  p1: [number, number],
  steps = 56,
): [number, number][] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    const k0 = u * u * u;
    const k1 = 3 * u * u * t;
    const k2 = 3 * u * t * t;
    const k3 = t * t * t;
    return [
      k0 * p0[0] + k1 * c1[0] + k2 * c2[0] + k3 * p1[0],
      k0 * p0[1] + k1 * c1[1] + k2 * c2[1] + k3 * p1[1],
    ] as [number, number];
  });
}

/** 꺾은선을 긋되 글자 자리를 지나는 토막은 건너뜁니다 — 선이 글자를 가로지르지 않게. */
function strokeClear(
  context: CanvasRenderingContext2D,
  points: [number, number][],
  zones: Rect[],
  pad: number,
) {
  context.beginPath();
  let pen = false;
  for (const [x, y] of points) {
    if (hits(zones, x, y, pad)) {
      pen = false;
      continue;
    }
    if (pen) context.lineTo(x, y);
    else context.moveTo(x, y);
    pen = true;
  }
  context.stroke();
}

/** 4갈래 반짝임 — 뾰족한 별보다 부드럽고 인화물에서 잘 읽힙니다. */
function sparkle(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  const waist = radius * 0.16;
  context.beginPath();
  context.moveTo(x, y - radius);
  context.quadraticCurveTo(x + waist, y - waist, x + radius, y);
  context.quadraticCurveTo(x + waist, y + waist, x, y + radius);
  context.quadraticCurveTo(x - waist, y + waist, x - radius, y);
  context.quadraticCurveTo(x - waist, y - waist, x, y - radius);
  context.closePath();
  context.fill();
}

function heart(context: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const s = size / 2;
  context.beginPath();
  context.moveTo(x, y + s * 0.9);
  context.bezierCurveTo(x - s * 1.6, y - s * 0.4, x - s * 0.55, y - s * 1.35, x, y - s * 0.35);
  context.bezierCurveTo(x + s * 0.55, y - s * 1.35, x + s * 1.6, y - s * 0.4, x, y + s * 0.9);
  context.closePath();
  context.fill();
}

function leaf(context: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.beginPath();
  context.moveTo(0, -size);
  context.quadraticCurveTo(size * 0.72, -size * 0.15, 0, size);
  context.quadraticCurveTo(-size * 0.72, -size * 0.15, 0, -size);
  context.closePath();
  context.fill();
  context.restore();
}

function wave(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  amplitude: number,
  cycles: number,
) {
  context.beginPath();
  const step = width / (cycles * 2);
  context.moveTo(x, y);
  for (let i = 0; i < cycles * 2; i += 1) {
    context.quadraticCurveTo(
      x + step * (i + 0.5),
      y + (i % 2 === 0 ? -amplitude : amplitude),
      x + step * (i + 1),
      y,
    );
  }
  context.stroke();
}

/** 마스킹 테이프 한 장 — 스크랩북 느낌의 핵심 장식. */
function tape(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  angle: number,
  color: string,
) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.globalAlpha = 0.72;
  context.fillStyle = color;
  context.fillRect(-width / 2, -height / 2, width, height);
  // 찢어진 테이프 끝을 톱니로 흉내 냅니다.
  context.globalAlpha = 0.5;
  const teeth = 6;
  for (let i = 0; i < teeth; i += 1) {
    const th = height / teeth;
    const inset = (i % 2 === 0 ? 1 : -1) * height * 0.08;
    context.fillRect(-width / 2 - inset, -height / 2 + i * th, inset > 0 ? inset : -inset, th);
    context.fillRect(width / 2 - (inset > 0 ? 0 : -inset), -height / 2 + i * th, Math.abs(inset), th);
  }
  context.restore();
}

const outlineCell = (
  context: CanvasRenderingContext2D,
  cell: LayoutCell,
  radius: number,
  color: string,
  lineWidth: number,
  alpha = 1,
) => {
  context.save();
  context.globalAlpha = alpha;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  roundedRect(context, cell.x, cell.y, cell.w, cell.h, radius);
  context.stroke();
  context.restore();
};

// ── 네온 아케이드 ────────────────────────────────────────────────────
// 오락실 간판: 스캔라인 + 네온 테두리 + 반짝임. 사진은 시안/핑크 이중 윤곽으로.
const arcade: Painter = {
  tile: (context, frame, tile, _title, cells, reserved, slots) => {
    context.save();
    context.globalAlpha = 0.05;
    context.fillStyle = "#ffffff";
    for (let y = 0; y < tile.h; y += 9) context.fillRect(0, y, tile.w, 3);
    context.restore();

    const zones = zonesOf(slots, reserved);
    const unit = Math.min(tile.w, tile.h);

    // 네온 테두리 — 인화 안전선 안쪽에 둘 자리가 있는 모양에서만(없으면 사진 윤곽이 네온을 맡습니다).
    const inset = borderInset(tile, cells);
    if (inset !== null) {
      context.save();
      context.lineWidth = 5;
      context.strokeStyle = frame.accent;
      roundedRect(context, inset, inset, tile.w - inset * 2, tile.h - inset * 2, 26);
      context.stroke();
      // 사진과의 사이가 넉넉할 때만 안쪽에 한 줄 더 — 좁으면 사진 윤곽과 붙어 지저분해집니다.
      if (photoMargin(tile, cells) - inset >= 30) {
        context.globalAlpha = 0.8;
        context.lineWidth = 2;
        context.strokeStyle = frame.sub;
        roundedRect(context, inset + 10, inset + 10, tile.w - inset * 2 - 20, tile.h - inset * 2 - 20, 18);
        context.stroke();
      }
      context.restore();
    }

    // 큰 반짝임 둘(왼쪽 위·오른쪽 아래). 글자나 사진과 겹치면 옆 귀퉁이로 옮기고, 거기도 안 되면 뺍니다.
    const big = unit * 0.045;
    const corner = inset !== null ? inset + big * 0.63 : PRINT_EDGE + big * 0.95;
    const fits = ([x, y]: [number, number]) =>
      !overlaps(zones, x - big, y - big, big * 2, big * 2) &&
      !overlaps(cells, x - big * 0.5, y - big * 0.5, big, big);
    const placeBig = (spots: [number, number][]) => {
      const spot = spots.find(fits);
      if (spot) sparkle(context, spot[0], spot[1], big);
    };
    context.save();
    context.fillStyle = frame.sub;
    placeBig([
      [corner, corner],
      [tile.w - corner, corner],
    ]);
    placeBig([
      [tile.w - corner, tile.h - corner],
      [corner, tile.h - corner],
    ]);
    context.fillStyle = frame.accent;
    context.globalAlpha = 0.85;
    for (let i = 0; i < 5; i += 1) {
      const radius = big * (0.35 + rand(i + 21) * 0.4);
      const spot = freeSpot(tile, cells, zones, i + 1, i + 9, radius + 8);
      if (spot) sparkle(context, spot[0], spot[1], radius);
    }
    context.restore();
  },
  cell: (context, frame, cell) => {
    // 핑크를 어긋나게 깔고 그 위에 시안 — 네온사인의 이중 잔상처럼 보입니다.
    context.save();
    context.translate(4, 4);
    outlineCell(context, cell, frame.photoRadius, frame.accent, 5, 0.85);
    context.restore();
    outlineCell(context, cell, frame.photoRadius, frame.sub, 3);
  },
};

// ── 리소 페이퍼 ──────────────────────────────────────────────────────
// 2도 인쇄: 망점 + 판이 살짝 어긋난 겹침. 사진에도 같은 어긋남을 줍니다.
const riso: Painter = {
  tile: (context, frame, tile, title, cells, reserved, slots) => {
    context.save();
    const step = 22;
    context.fillStyle = frame.accent;
    for (let y = step; y < tile.h; y += step) {
      context.globalAlpha = 0.2 * (1 - y / tile.h) + 0.04;
      for (let x = step; x < tile.w; x += step) {
        context.beginPath();
        context.arc(x + ((y / step) % 2) * (step / 2), y, 4, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.restore();

    // 오버프린트한 큰 원 하나 — 리소 특유의 색 겹침.
    context.save();
    context.globalAlpha = 0.17;
    context.fillStyle = frame.accent;
    context.beginPath();
    context.arc(tile.w * 0.86, tile.h * 0.09, Math.min(tile.w, tile.h) * 0.13, 0, Math.PI * 2);
    context.fill();
    context.restore();

    // 머리글 아래 물결선 — 이름과 영문 문구 사이가 좁으면 영문 문구 아래로 내립니다.
    // (예전에는 늘 이름 바로 밑에 그어서, 세로 4컷에서 영문 문구에 취소선을 그은 것처럼 보였습니다.)
    const waveWidth = Math.min((title.maxWidth ?? tile.w) * 0.66, tile.w * 0.42);
    const waveY = ruleBelowTitle(title, zonesOf(slots, reserved), cells, waveWidth / 2, 20);
    if (waveY !== null) {
      context.save();
      context.strokeStyle = frame.accent;
      context.lineWidth = 4;
      context.lineCap = "round";
      wave(context, title.x - waveWidth / 2, waveY, waveWidth, 5, 4);
      context.restore();
    }

    // 어긋난 두 겹 테두리 — 인화 안전선 안쪽에 자리가 있는 모양에서만
    const inset = borderInset(tile, cells);
    if (inset !== null) {
      context.save();
      context.globalAlpha = 0.32;
      context.strokeStyle = frame.ink;
      context.lineWidth = 3;
      context.strokeRect(inset, inset, tile.w - inset * 2, tile.h - inset * 2);
      context.globalAlpha = 0.26;
      context.strokeStyle = frame.accent;
      context.strokeRect(inset + 6, inset + 5, tile.w - inset * 2, tile.h - inset * 2);
      context.restore();
    }
  },
  cell: (context, frame, cell) => {
    context.save();
    context.translate(6, 5);
    outlineCell(context, cell, frame.photoRadius, frame.accent, 4, 0.55);
    context.restore();
    outlineCell(context, cell, frame.photoRadius, frame.ink, 2.5, 0.7);
  },
};

// ── 모노크롬 스튜디오 ────────────────────────────────────────────────
// 사진관 인화지: 두 겹 헤어라인 + 네 귀 표시 + 얇은 괘선.
const mono: Painter = {
  tile: (context, frame, tile, title, cells, reserved, slots) => {
    // 헤어라인 테두리와 네 귀 표시 — 인화 안전선 안쪽에 자리가 있는 모양에서만.
    // (예전의 재단 표시는 종이 끝에서 1mm 안쪽이라 프린터가 잘라내 한쪽만 남았습니다.)
    const inset = borderInset(tile, cells);
    if (inset !== null) {
      context.save();
      context.strokeStyle = frame.sub;
      context.globalAlpha = 0.5;
      context.lineWidth = 2;
      context.strokeRect(inset, inset, tile.w - inset * 2, tile.h - inset * 2);
      if (photoMargin(tile, cells) - inset >= 30) {
        context.globalAlpha = 0.28;
        context.lineWidth = 1.5;
        context.strokeRect(inset + 7, inset + 7, tile.w - inset * 2 - 14, tile.h - inset * 2 - 14);
      }
      // 네 귀를 굵게 덧그어 사진 마운트의 모서리처럼 — 사진관 느낌을 살립니다.
      context.globalAlpha = 0.85;
      context.lineWidth = 3.5;
      const mark = Math.min(tile.w, tile.h) * 0.035;
      const corners: [number, number, number, number][] = [
        [inset, inset, 1, 1],
        [tile.w - inset, inset, -1, 1],
        [inset, tile.h - inset, 1, -1],
        [tile.w - inset, tile.h - inset, -1, -1],
      ];
      corners.forEach(([x, y, dx, dy]) => {
        context.beginPath();
        context.moveTo(x, y + dy * mark);
        context.lineTo(x, y);
        context.lineTo(x + dx * mark, y);
        context.stroke();
      });
      context.restore();
    }

    // 머리글 아래 괘선 — 영문 문구를 가로지르지 않는 자리에 긋습니다.
    const ruleHalf = Math.round(Math.min((title.maxWidth ?? tile.w) * 0.42, tile.w * 0.18));
    const ruleY = ruleBelowTitle(title, zonesOf(slots, reserved), cells, ruleHalf, 18);
    if (ruleY !== null) {
      context.save();
      context.strokeStyle = frame.accent;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(title.x - ruleHalf, ruleY);
      context.lineTo(title.x + ruleHalf, ruleY);
      context.stroke();
      // 괘선 가운데의 작은 마름모
      context.fillStyle = frame.accent;
      context.translate(title.x, ruleY);
      context.rotate(Math.PI / 4);
      const d = 7;
      context.fillRect(-d / 2, -d / 2, d, d);
      context.restore();
    }
  },
  cell: (context, frame, cell) => {
    outlineCell(context, cell, frame.photoRadius, frame.sub, 2, 0.55);
  },
};

// ── 필름 스트립 ──────────────────────────────────────────────────────
// 퍼포레이션 + 컷마다 프레임 번호. 실제 35mm 필름의 표기를 흉내 냅니다.
const film: Painter = {
  // 세로로 긴 조각에서는 양옆에 필름 구멍과 주황 띠가 서므로, 글자는 그 안쪽에만 둡니다.
  // (예전에는 이름이 열두 자만 넘어도 글자 끝이 주황 띠에 닿았습니다.)
  inset: (tile) => (tile.h >= tile.w ? 52 : 0),
  tile: (context, frame, tile) => {
    context.save();
    context.fillStyle = frame.mat;
    const vertical = tile.h >= tile.w;
    const holeLong = 26;
    const holeShort = 17;
    const gap = 44;
    const margin = 13;
    if (vertical) {
      for (let y = gap; y < tile.h - gap; y += gap) {
        roundedRect(context, margin, y, holeShort, holeLong, 4);
        context.fill();
        roundedRect(context, tile.w - margin - holeShort, y, holeShort, holeLong, 4);
        context.fill();
      }
    } else {
      for (let x = gap; x < tile.w - gap; x += gap) {
        roundedRect(context, x, margin, holeLong, holeShort, 4);
        context.fill();
        roundedRect(context, x, tile.h - margin - holeShort, holeLong, holeShort, 4);
        context.fill();
      }
    }
    context.restore();

    // 필름 베이스의 주황 띠 + 규격 표기
    context.save();
    context.globalAlpha = 0.5;
    context.fillStyle = frame.accent;
    if (vertical) context.fillRect(margin + holeShort + 6, 0, 3, tile.h);
    else context.fillRect(0, margin + holeShort + 6, tile.w, 3);
    context.globalAlpha = 0.85;
    context.fillStyle = frame.accent;
    context.font = `700 15px ${FONT_STACKS.mono}`;
    context.textBaseline = "middle";
    if (vertical) {
      context.save();
      context.translate(tile.w - 22, tile.h * 0.5);
      context.rotate(Math.PI / 2);
      context.textAlign = "center";
      context.fillText("35mm · ISO 400 · DX", 0, 0);
      context.restore();
    } else {
      context.textAlign = "center";
      context.fillText("35mm · ISO 400 · DX", tile.w * 0.5, tile.h - 24);
    }
    context.restore();
  },
  cell: (context, frame, cell, index) => {
    outlineCell(context, cell, frame.photoRadius, frame.mat, 3, 0.9);
    context.save();
    context.fillStyle = frame.accent;
    // 세로 4컷은 칸 사이가 18px 뿐이라, 글자가 다음 사진을 침범하지 않게 작게 붙입니다.
    context.font = `700 13px ${FONT_STACKS.mono}`;
    context.textAlign = "left";
    context.textBaseline = "top";
    // 필름의 컷 번호 표기(12, 12A, 13 …)
    const label = `${11 + index}${index % 2 === 1 ? "A" : ""}`;
    context.fillText(label, cell.x + 6, cell.y + cell.h + 2);
    context.restore();
  },
};

// ── 소다 팝 ──────────────────────────────────────────────────────────
// 탄산 방울 + 물결 띠. 사진은 굵고 둥근 주황 테두리로 스티커처럼.
const soda: Painter = {
  tile: (context, frame, tile, title, cells, reserved, slots) => {
    context.save();
    context.fillStyle = frame.mat;
    for (let i = 0; i < 14; i += 1) {
      context.globalAlpha = 0.25 + rand(i + 3) * 0.35;
      const radius = Math.min(tile.w, tile.h) * (0.018 + rand(i + 31) * 0.05);
      context.beginPath();
      context.arc(rand(i + 5) * tile.w, rand(i + 17) * tile.h, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();

    // 발치 물결 — 문구·날짜 도장을 가로지르지 않는 빈 띠에 긋습니다.
    // (예전에는 높이를 종이 비율로만 정해서, 2×2 격자에서 날짜 도장 위를 지나갔습니다.)
    const spot = footWave(tile, cells, zonesOf(slots, reserved), title, tile.h * 0.012, 5);
    if (spot) {
      context.save();
      context.globalAlpha = 0.5;
      context.strokeStyle = frame.accent;
      context.lineWidth = 5;
      context.lineCap = "round";
      wave(context, spot.x0, spot.y, spot.x1 - spot.x0, spot.amplitude, spot.cycles);
      context.restore();
    }
  },
  cell: (context, frame, cell) => {
    outlineCell(context, cell, frame.photoRadius, frame.accent, 7);
    context.save();
    context.globalAlpha = 0.9;
    context.fillStyle = frame.paper;
    context.beginPath();
    context.arc(cell.x + cell.w - 20, cell.y + 20, 9, 0, Math.PI * 2);
    context.fill();
    context.restore();
  },
};

// ── 체리 블라썸 ──────────────────────────────────────────────────────
// 흩날리는 꽃잎 + 점선 레이스 테두리 + 작은 하트.
const blossom: Painter = {
  tile: (context, frame, tile, _title, cells, reserved, slots) => {
    const zones = zonesOf(slots, reserved);
    context.save();
    for (let i = 0; i < 16; i += 1) {
      const size = Math.min(tile.w, tile.h) * (0.016 + rand(i + 41) * 0.028);
      // 꽃잎이 글자 밑에 깔리면 얼룩처럼 보여, 글자 자리에 떨어진 것은 빈 여백으로 옮깁니다.
      const spot = freeSpot(tile, cells, zones, i + 2, i + 13, size + 6);
      if (!spot) continue;
      context.globalAlpha = 0.3 + rand(i + 7) * 0.4;
      context.fillStyle = i % 3 === 0 ? frame.accent : frame.mat;
      leaf(context, spot[0], spot[1], size, rand(i + 23) * Math.PI);
    }
    context.restore();

    // 점선 레이스 테두리 — 인화 안전선 안쪽에 자리가 있는 모양에서만
    const inset = borderInset(tile, cells);
    if (inset !== null) {
      context.save();
      context.globalAlpha = 0.55;
      context.strokeStyle = frame.accent;
      context.lineWidth = 3;
      context.lineCap = "round";
      context.setLineDash([2, 12]);
      roundedRect(context, inset, inset, tile.w - inset * 2, tile.h - inset * 2, 22);
      context.stroke();
      context.restore();
    }
  },
  cell: (context, frame, cell) => {
    context.save();
    context.strokeStyle = frame.accent;
    context.lineWidth = 3.5;
    context.lineCap = "round";
    context.setLineDash([2, 10]);
    roundedRect(context, cell.x, cell.y, cell.w, cell.h, frame.photoRadius);
    context.stroke();
    context.restore();
    context.save();
    context.fillStyle = frame.accent;
    heart(context, cell.x + cell.w - 22, cell.y + 22, 22);
    context.restore();
  },
};

// ── 포레스트 ─────────────────────────────────────────────────────────
// 달 + 나무 실루엣 + 나뭇잎. 조용한 숲의 밤.
const forest: Painter = {
  tile: (context, frame, tile, _title, cells, reserved, slots) => {
    context.save();
    context.globalAlpha = 0.22;
    context.fillStyle = frame.accent;
    context.beginPath();
    context.arc(tile.w * 0.82, tile.h * 0.07, Math.min(tile.w, tile.h) * 0.1, 0, Math.PI * 2);
    context.fill();
    context.restore();

    // 아래쪽 나무 실루엣
    context.save();
    context.globalAlpha = 0.4;
    context.fillStyle = frame.mat;
    const count = Math.max(5, Math.round(tile.w / 90));
    for (let i = 0; i < count; i += 1) {
      const x = (tile.w / count) * (i + 0.5);
      const height = tile.h * (0.035 + rand(i + 11) * 0.045);
      const width = height * 0.5;
      context.beginPath();
      context.moveTo(x, tile.h - height);
      context.lineTo(x + width / 2, tile.h);
      context.lineTo(x - width / 2, tile.h);
      context.closePath();
      context.fill();
    }
    context.restore();

    const zones = zonesOf(slots, reserved);
    context.save();
    for (let i = 0; i < 9; i += 1) {
      const size = Math.min(tile.w, tile.h) * (0.014 + rand(i + 37) * 0.022);
      const spot = freeSpot(tile, cells, zones, i + 6, i + 29, size + 6);
      if (!spot) continue;
      context.globalAlpha = 0.25 + rand(i + 19) * 0.3;
      context.fillStyle = frame.accent;
      leaf(context, spot[0], spot[1], size, rand(i + 43) * Math.PI);
    }
    context.restore();
  },
  cell: (context, frame, cell) => {
    outlineCell(context, cell, frame.photoRadius, frame.sub, 2.5, 0.65);
    context.save();
    context.globalAlpha = 0.9;
    context.fillStyle = frame.accent;
    leaf(context, cell.x + cell.w - 20, cell.y + 20, 15, -0.5);
    context.restore();
  },
};

// ── 크래프트 노트 ────────────────────────────────────────────────────
// 종이결 + 박음질 테두리 + 사진 귀퉁이의 마스킹 테이프. 스크랩북처럼.
const kraft: Painter = {
  tile: (context, frame, tile, _title, cells) => {
    context.save();
    const step = 17;
    context.fillStyle = frame.ink;
    for (let y = step; y < tile.h; y += step) {
      context.globalAlpha = 0.05;
      for (let x = step; x < tile.w; x += step) {
        context.beginPath();
        context.arc(x + ((y / step) % 2) * (step / 2), y, 2.2, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.restore();

    // 박음질(스티치) 테두리 — 인화 안전선 안쪽에 자리가 있는 모양에서만
    const inset = borderInset(tile, cells);
    if (inset !== null) {
      context.save();
      context.globalAlpha = 0.45;
      context.strokeStyle = frame.ink;
      context.lineWidth = 3;
      context.lineCap = "butt";
      context.setLineDash([11, 9]);
      context.strokeRect(inset, inset, tile.w - inset * 2, tile.h - inset * 2);
      context.restore();
    }
  },
  cell: (context, frame, cell, index, _tile, _count, zones, cells) => {
    outlineCell(context, cell, frame.photoRadius, frame.ink, 2, 0.35);
    const colors = [frame.accent, frame.sub];
    kraftTapes(cells.length ? cells : [cell], zones, cells.length ? index : 0).forEach((spot) => {
      tape(context, spot.x, spot.y, spot.width, spot.height, spot.angle, colors[spot.order]);
    });
  },
};

type TapeSpot = { x: number; y: number; angle: number; width: number; height: number; order: number };

/**
 * 크래프트 프레임에서 index 번째 사진에 붙일 마스킹 테이프들.
 * 테이프는 사진의 마주 보는 두 귀퉁이에 귀퉁이를 가로질러 붙입니다. 다만
 *  - 글자를 덮게 되는 귀퉁이에는 붙이지 않고(예전에는 2×2 격자 둘째 칸의 테이프가 영문 문구를 덮었습니다),
 *  - 앞 컷이 이미 붙인 자리 바로 옆에도 붙이지 않습니다(이웃한 사진의 테이프가 한데 뭉치면 지저분합니다).
 * 그래서 첫 컷부터 차례로 자리를 정해 나가야 하고, 같은 입력이면 늘 같은 결과가 나옵니다.
 */
function kraftTapes(cells: LayoutCell[], zones: Rect[], index: number): TapeSpot[] {
  const tilt = 0.7;
  const placed: TapeSpot[] = [];
  let mine: TapeSpot[] = [];
  for (let i = 0; i <= index && i < cells.length; i += 1) {
    const cell = cells[i];
    const width = clampTo(Math.min(cell.w, cell.h) * 0.34, 90, 190);
    const height = width * 0.325;
    const halfW = (width / 2) * Math.cos(tilt) + (height / 2) * Math.sin(tilt);
    const halfH = (width / 2) * Math.sin(tilt) + (height / 2) * Math.cos(tilt);
    const corner = (right: boolean, bottom: boolean, order: number): TapeSpot => ({
      x: right ? cell.x + cell.w - 6 : cell.x + 6,
      y: bottom ? cell.y + cell.h - 6 : cell.y + 6,
      // 귀퉁이를 가로지르는 방향(왼쪽 위·오른쪽 아래는 ↗, 오른쪽 위·왼쪽 아래는 ↘)에 손맛만큼의 흔들림
      angle: (right === bottom ? -tilt : tilt) + (rand(i * 7 + order * 3 + 2) - 0.5) * 0.2,
      width,
      height,
      order,
    });
    const clear = (spot: TapeSpot) =>
      !overlaps(zones, spot.x - halfW - 6, spot.y - halfH - 6, halfW * 2 + 12, halfH * 2 + 12) &&
      !placed.some((other) => Math.hypot(other.x - spot.x, other.y - spot.y) < width * 0.9);
    // 컷마다 시작 귀퉁이를 좌우로 바꿔 보고, 두 장 다 붙일 수 있는 짝을 고릅니다.
    const startRight = i % 2 === 1;
    const pairs = [
      [corner(startRight, false, 0), corner(!startRight, true, 1)],
      [corner(!startRight, false, 0), corner(startRight, true, 1)],
    ];
    const pair = pairs.find((candidate) => candidate.every(clear)) ?? pairs[0];
    mine = pair.filter(clear);
    placed.push(...mine);
  }
  return mine;
}

// ── 스티커 콜라주 ────────────────────────────────────────────────────
// 찢어 붙인 색종이 위에 다이컷 스티커를 잔뜩 올린 느낌(수련회 포스터 계열).
// 스티커는 흰 테두리 → 본체 → 검정 키라인 순서로 그려야 오려 붙인 것처럼 보입니다.

const SCRAP_COLORS = [
  "#f2549a", "#7fd4c1", "#ffd84d", "#9b7fd4",
  "#5b9bd5", "#f58a3c", "#8cc63f", "#f5eedc",
];

/** 흰 테두리 + 본체 + 검정 키라인. path 는 여러 번 호출되므로 매번 새로 그려야 합니다. */
function sticker(
  context: CanvasRenderingContext2D,
  path: () => void,
  fill: string,
  size: number,
) {
  context.save();
  context.lineJoin = "round";
  context.lineCap = "round";
  context.strokeStyle = "#ffffff";
  context.lineWidth = size * 0.36;
  path();
  context.stroke();
  context.fillStyle = fill;
  path();
  context.fill();
  context.strokeStyle = "#1a1a1a";
  context.lineWidth = size * 0.1;
  path();
  context.stroke();
  context.restore();
}

/** 찢어진 종이 조각 — 가장자리를 살짝 들쭉날쭉하게 만듭니다. */
function scrap(
  context: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  angle: number,
  color: string,
  seed: number,
) {
  context.save();
  context.translate(cx, cy);
  context.rotate(angle);
  context.beginPath();
  const jag = Math.min(w, h) * 0.06;
  const steps = 7;
  const corners: [number, number][] = [
    [-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2],
  ];
  let k = seed;
  corners.forEach(([x0, y0], index) => {
    const [x1, y1] = corners[(index + 1) % 4];
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      k += 1;
      const off = (rand(k) - 0.5) * jag;
      const px = x0 + (x1 - x0) * t + (y1 - y0 ? off : 0);
      const py = y0 + (y1 - y0) * t + (x1 - x0 ? off : 0);
      if (index === 0 && s === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
  });
  context.closePath();
  context.fillStyle = color;
  context.fill();
  context.restore();
}

function pixelHeart(context: CanvasRenderingContext2D, cx: number, cy: number, unit: number, color: string) {
  const grid = [
    "011011 0",
    "111111 1",
    "111111 1",
    "011111 0",
    "001110 0",
    "000100 0",
  ].map((row) => row.replace(/\s/g, ""));
  const w = grid[0].length;
  context.save();
  context.fillStyle = color;
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === "1") {
        context.fillRect(cx + (x - w / 2) * unit, cy + (y - grid.length / 2) * unit, unit + 0.6, unit + 0.6);
      }
    }
  });
  context.restore();
}

function smiley(context: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  sticker(context, () => {
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
  }, "#ffd84d", r * 0.5);
  context.save();
  context.fillStyle = "#1a1a1a";
  const er = r * 0.13;
  context.beginPath();
  context.arc(cx - r * 0.34, cy - r * 0.22, er, 0, Math.PI * 2);
  context.arc(cx + r * 0.34, cy - r * 0.22, er, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#1a1a1a";
  context.lineWidth = r * 0.13;
  context.lineCap = "round";
  context.beginPath();
  context.arc(cx, cy + r * 0.06, r * 0.48, 0.35, Math.PI - 0.35);
  context.stroke();
  context.restore();
}

function butterfly(context: CanvasRenderingContext2D, cx: number, cy: number, s: number, color: string) {
  sticker(context, () => {
    context.beginPath();
    context.ellipse(cx - s * 0.42, cy - s * 0.28, s * 0.44, s * 0.36, -0.5, 0, Math.PI * 2);
    context.ellipse(cx + s * 0.42, cy - s * 0.28, s * 0.44, s * 0.36, 0.5, 0, Math.PI * 2);
    context.ellipse(cx - s * 0.34, cy + s * 0.34, s * 0.32, s * 0.28, 0.4, 0, Math.PI * 2);
    context.ellipse(cx + s * 0.34, cy + s * 0.34, s * 0.32, s * 0.28, -0.4, 0, Math.PI * 2);
  }, color, s * 0.42);
}

function starShape(context: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  sticker(context, () => {
    context.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const rad = i % 2 === 0 ? r : r * 0.44;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const px = cx + rad * Math.cos(a);
      const py = cy + rad * Math.sin(a);
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
  }, color, r * 0.5);
}

function musicNote(context: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  context.save();
  context.strokeStyle = "#1a1a1a";
  context.fillStyle = "#1a1a1a";
  context.lineWidth = s * 0.16;
  context.lineCap = "round";
  context.beginPath();
  context.ellipse(cx - s * 0.28, cy + s * 0.55, s * 0.34, s * 0.26, -0.35, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.moveTo(cx + s * 0.02, cy + s * 0.5);
  context.lineTo(cx + s * 0.02, cy - s * 0.6);
  context.lineTo(cx + s * 0.6, cy - s * 0.9);
  context.stroke();
  context.restore();
}

/** 손으로 그은 낙서선 — 지그재그·물결. */
function doodle(context: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number) {
  context.save();
  context.strokeStyle = "#1a1a1a";
  context.lineWidth = Math.max(2, s * 0.09);
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(x, y);
  for (let i = 1; i <= 5; i += 1) {
    context.quadraticCurveTo(
      x + s * (i - 0.5) * 0.4,
      y + (i % 2 === 0 ? -s * 0.4 : s * 0.4) * (0.6 + rand(seed + i) * 0.8),
      x + s * i * 0.4,
      y,
    );
  }
  context.stroke();
  context.restore();
}

type Region = [number, number, number, number, number];

const stickerDecor: Painter = {
  tile: (context, _frame, tile, _title, cells, reserved, slots) => {
    const unit = Math.min(tile.w, tile.h);
    // 비켜 갈 자리 = 로고·태그 자리 + 실제로 찍히는 글자(날짜 도장 등)
    const zones = zonesOf(slots, reserved);

    // 사진이 덮을 영역. 장식을 여기 두면 안 보이므로, 스티커는 이 바깥과 경계에만 놓습니다.
    const box = cells.length
      ? {
          x0: Math.min(...cells.map((c) => c.x)),
          y0: Math.min(...cells.map((c) => c.y)),
          x1: Math.max(...cells.map((c) => c.x + c.w)),
          y1: Math.max(...cells.map((c) => c.y + c.h)),
        }
      : { x0: tile.w, y0: tile.h, x1: 0, y1: 0 };

    // 스티커가 종이 밖으로 잘리지 않게 물리는 여유. 조각 하나가 반쯤 잘리면 지저분해 보입니다.
    const inset = unit * 0.125;
    const clamp = (p: { x: number; y: number }) => ({
      x: Math.min(Math.max(p.x, inset), tile.w - inset),
      y: Math.min(Math.max(p.y, inset), tile.h - inset),
    });

    /**
     * 여백(머리·발치·좌우) 안의 한 점. 사진에 가리지 않는 자리만 고르고,
     * 로고·태그 자리(reserved)에 떨어지면 다른 씨앗으로 다시 뽑습니다.
     */
    // 스티커의 '중심'만 보면 가장자리에 걸친 조각이 로고를 침범합니다 —
    // 스티커 크기만큼 부풀려서 판정합니다.
    const pad = unit * 0.13;
    const blocked = (p: { x: number; y: number }) =>
      zones.some(
        (r) =>
          p.x >= r.x - pad &&
          p.x <= r.x + r.w + pad &&
          p.y >= r.y - pad &&
          p.y <= r.y + r.h + pad,
      );
    // 자리를 못 찾으면 **그리지 않습니다**. 예전엔 마지막에 그냥 놓아 버려서
    // 로고 뒤로 스티커가 깔려 글자가 잘려 보였습니다.
    const spotInMargin = (seed: number) => {
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const p = clamp(pickRegion(seed + attempt * 997));
        if (!blocked(p)) return p;
      }
      return null;
    };

    const pickRegion = (seed: number) => {
      const top = box.y0;
      const bottom = tile.h - box.y1;
      const side = Math.max(box.x0, tile.w - box.x1);
      // [x, y, 폭, 높이, 넓이가중치] — 넓은 여백일수록 스티커가 많이 붙습니다.
      const candidates: Region[] = [
        [0, 0, tile.w, top, top * tile.w],                       // 머리
        [0, box.y1, tile.w, bottom, bottom * tile.w],            // 발치
        [0, box.y0, box.x0, box.y1 - box.y0, side * (box.y1 - box.y0)], // 왼쪽
        [box.x1, box.y0, tile.w - box.x1, box.y1 - box.y0, side * (box.y1 - box.y0)], // 오른쪽
      ];
      // 스티커 한 장이 통째로 들어갈 수 없는 좁은 여백은 아예 뺍니다.
      // (세로 스트립의 좌우 여백은 40px 뿐이라, 여기에 놓으면 반드시 잘립니다.)
      const regions = candidates.filter((r) => r[2] > unit * 0.2 && r[3] > unit * 0.2);
      if (!regions.length) return { x: rand(seed) * tile.w, y: rand(seed + 1) * tile.h };
      const total = regions.reduce((sum, r) => sum + r[4], 0);
      let pick = rand(seed + 7) * total;
      for (const [rx, ry, rw, rh, weight] of regions) {
        if (pick <= weight) return { x: rx + rand(seed + 3) * rw, y: ry + rand(seed + 5) * rh };
        pick -= weight;
      }
      const [rx, ry, rw, rh] = regions[0];
      return { x: rx + rand(seed + 3) * rw, y: ry + rand(seed + 5) * rh };
    };

    // ① 찢어 붙인 색종이 — 종이 전체를 촘촘히 덮어 여백이 어디서 잘려도 색이 나오게 합니다.
    for (let i = 0; i < 22; i += 1) {
      scrap(
        context,
        rand(i + 1) * tile.w,
        rand(i + 40) * tile.h,
        unit * (0.30 + rand(i + 71) * 0.40),
        unit * (0.18 + rand(i + 91) * 0.26),
        (rand(i + 111) - 0.5) * 0.7,
        SCRAP_COLORS[i % SCRAP_COLORS.length],
        i * 17,
      );
    }

    // ② 마스킹 테이프 — 여백에
    for (let i = 0; i < 3; i += 1) {
      const p = spotInMargin(i * 31 + 5);
      if (!p) continue;
      tape(context, p.x, p.y, unit * 0.26, unit * 0.07, (rand(i + 65) - 0.5) * 1.4, i % 2 ? "#ffd84d" : "#7fd4c1");
    }

    // ③ 낙서선 + 스티커 — 전부 여백 기준. 사진을 살짝 물어도 겹쳐 붙인 느낌이라 자연스럽습니다.
    for (let i = 0; i < 3; i += 1) {
      const p = spotInMargin(i * 41 + 200);
      if (!p) continue;
      doodle(context, p.x, p.y, unit * 0.10, i * 9);
    }
    const s = unit * 0.11;
    for (let i = 0; i < 3; i += 1) {
      const p = spotInMargin(i * 53 + 300);
      if (!p) continue;
      pixelHeart(context, p.x, p.y, s * 0.2, i % 2 ? "#e23b3b" : "#f2549a");
    }
    for (let i = 0; i < 2; i += 1) {
      const p = spotInMargin(i * 59 + 400);
      if (!p) continue;
      smiley(context, p.x, p.y, s * (0.62 + rand(i + 430) * 0.3));
    }
    for (let i = 0; i < 2; i += 1) {
      const p = spotInMargin(i * 61 + 500);
      if (!p) continue;
      butterfly(context, p.x, p.y, s * 0.72, i % 2 ? "#9b7fd4" : "#5b9bd5");
    }
    for (let i = 0; i < 2; i += 1) {
      const p = spotInMargin(i * 67 + 600);
      if (!p) continue;
      starShape(context, p.x, p.y, s * 0.46, "#ffd84d");
    }
    for (let i = 0; i < 2; i += 1) {
      const p = spotInMargin(i * 71 + 700);
      if (!p) continue;
      musicNote(context, p.x, p.y, s * 0.46);
    }
  },
  cell: (context, frame, cell, index) => {
    // 사진도 오려 붙인 스티커처럼 — 두꺼운 흰 테두리 + 검정 키라인
    const r = frame.photoRadius;
    context.save();
    context.lineJoin = "round";
    context.strokeStyle = "#ffffff";
    context.lineWidth = Math.min(cell.w, cell.h) * 0.055;
    roundedRect(context, cell.x, cell.y, cell.w, cell.h, r);
    context.stroke();
    context.strokeStyle = "#1a1a1a";
    context.lineWidth = Math.min(cell.w, cell.h) * 0.016;
    roundedRect(context, cell.x, cell.y, cell.w, cell.h, r);
    context.stroke();
    context.restore();

    // 귀퉁이에 스티커 한두 개
    const s = Math.min(cell.w, cell.h) * 0.2;
    if (index % 2 === 0) {
      smiley(context, cell.x + cell.w - s * 0.35, cell.y + s * 0.3, s * 0.32);
    } else {
      pixelHeart(context, cell.x + s * 0.32, cell.y + s * 0.28, s * 0.075, "#e23b3b");
    }
    if (index === 1) starShape(context, cell.x + s * 0.3, cell.y + cell.h - s * 0.3, s * 0.26, "#ffd84d");
  },
};

// ── 계절·행사 6종의 공용 도형 ────────────────────────────────────────

/** 6갈래 눈 결정 — 가지 끝에 잔가지 한 쌍. 호출 쪽에서 strokeStyle·lineWidth 를 정합니다. */
function snowflake(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  context.save();
  context.translate(x, y);
  context.lineCap = "round";
  for (let i = 0; i < 6; i += 1) {
    context.rotate(Math.PI / 3);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(0, -radius);
    context.moveTo(0, -radius * 0.55);
    context.lineTo(radius * 0.24, -radius * 0.78);
    context.moveTo(0, -radius * 0.55);
    context.lineTo(-radius * 0.24, -radius * 0.78);
    context.stroke();
  }
  context.restore();
}

/** 은행잎 — 아래 잎자루에서 위로 퍼지는 부채꼴, 상단 가운데가 살짝 파입니다. */
function ginkgo(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.beginPath();
  context.moveTo(0, size * 0.9);
  context.quadraticCurveTo(-size * 0.5, size * 0.5, -size * 0.8, -size * 0.2);
  context.quadraticCurveTo(-size * 0.3, -size * 0.75, 0, -size * 0.5);
  context.quadraticCurveTo(size * 0.3, -size * 0.75, size * 0.8, -size * 0.2);
  context.quadraticCurveTo(size * 0.5, size * 0.5, 0, size * 0.9);
  context.closePath();
  context.fill();
  context.restore();
}

/** 채운 별(다이컷 스티커가 아닌 밋밋한 별 — 별밤·불가사리에 씁니다). */
function flatStar(
  context: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  innerRatio: number,
  angle = -Math.PI / 2,
) {
  context.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : radius * innerRatio;
    const a = (Math.PI / 5) * i + angle;
    const px = cx + r * Math.cos(a);
    const py = cy + r * Math.sin(a);
    if (i === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
  context.fill();
}

/** 초승달 — 원에서 어긋난 원을 도려낸 모양. */
function crescent(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  context.save();
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  // 오른쪽 위로 어긋난 원을 빼서 낫 모양을 남깁니다.
  context.arc(x + radius * 0.45, y - radius * 0.18, radius * 0.82, 0, Math.PI * 2, true);
  context.fill("evenodd");
  context.restore();
}

/** 깃발 줄(가랜드) — 살짝 처진 줄에 삼각 깃발이 매달립니다. */
function bunting(
  context: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  sag: number,
  colors: string[],
  count: number,
  /** 글자가 찍히는 자리 — 여기를 지나는 줄 토막과 깃발은 그리지 않습니다. */
  zones: Rect[] = [],
) {
  const at = (t: number) => {
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2 + sag;
    const u = 1 - t;
    return {
      x: u * u * x0 + 2 * u * t * mx + t * t * x1,
      y: u * u * y0 + 2 * u * t * my + t * t * y1,
    };
  };
  context.save();
  context.lineWidth = 3;
  context.lineCap = "round";
  strokeClear(
    context,
    Array.from({ length: 49 }, (_, i) => {
      const p = at(i / 48);
      return [p.x, p.y] as [number, number];
    }),
    zones,
    8,
  );
  const flag = Math.hypot(x1 - x0, y1 - y0) / (count * 2.4);
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count;
    const p = at(t);
    // 글자에 닿는 깃발은 뺍니다 — 가랜드가 이름 양옆으로 늘어진 모양이 됩니다.
    if (overlaps(zones, p.x - flag * 0.7 - 8, p.y - 4, flag * 1.4 + 16, flag * 1.25 + 12)) continue;
    context.fillStyle = colors[i % colors.length];
    context.beginPath();
    context.moveTo(p.x - flag * 0.7, p.y);
    context.lineTo(p.x + flag * 0.7, p.y);
    context.lineTo(p.x, p.y + flag * 1.25);
    context.closePath();
    context.fill();
  }
  context.restore();
}

/** 분필로 그은 듯한 삐뚤빼뚤한 사각 테두리. 두 번 겹쳐 그으면 분필 질감이 삽니다. */
function chalkRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  jitter: number,
  seed: number,
) {
  const corners: [number, number][] = [
    [x, y], [x + w, y], [x + w, y + h], [x, y + h],
  ];
  context.beginPath();
  let k = seed;
  corners.forEach(([cx, cy], index) => {
    const [nx, ny] = corners[(index + 1) % 4];
    const steps = 6;
    for (let s = 0; s <= steps; s += 1) {
      k += 1;
      const t = s / steps;
      const px = cx + (nx - cx) * t + (rand(k) - 0.5) * jitter;
      const py = cy + (ny - cy) * t + (rand(k + 0.5) - 0.5) * jitter;
      if (index === 0 && s === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
  });
  context.closePath();
  context.stroke();
}

// ── 오션 웨이브 ──────────────────────────────────────────────────────
// 해질녘 바다: 코랄 해 + 발치의 바다와 물결 + 물거품. 사진엔 불가사리 하나.
const ocean: Painter = {
  tile: (context, frame, tile, title, cells, reserved, slots) => {
    const zones = zonesOf(slots, reserved);

    // 해 — 위쪽에 반투명 코랄 원 두 겹. 이름이나 영문 문구가 길어 해 위까지 오면 해를 옅게 낮춥니다
    // (영문 문구가 해와 같은 코랄색이라, 진한 해 위에서는 글자가 묻힙니다).
    const sunX = tile.w * 0.14;
    const sunY = tile.h * 0.08;
    const sunCore = Math.min(tile.w, tile.h) * 0.055;
    const sunDim = overlaps(zones, sunX - sunCore, sunY - sunCore, sunCore * 2, sunCore * 2) ? 0.3 : 1;
    context.save();
    context.fillStyle = frame.accent;
    context.globalAlpha = 0.2 * sunDim;
    context.beginPath();
    context.arc(sunX, sunY, Math.min(tile.w, tile.h) * 0.09, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 0.5 * sunDim;
    context.beginPath();
    context.arc(sunX, sunY, sunCore, 0, Math.PI * 2);
    context.fill();
    context.restore();

    // 발치의 물 — 예전에는 물결 세 줄을 종이 비율로만 놓아서 날짜 도장을 가로질렀습니다.
    // 이제 글자 아래에서만 그립니다.
    const cellsBottom = Math.max(...cells.map((cell) => cell.y + cell.h));
    context.save();
    context.lineCap = "round";
    if (isColumn(tile, cells)) {
      // 글자 기둥 모양(가로 4컷 띠): 사진 아래 여백에 물결 한 줄(인화 안전선 안쪽)
      const top = cellsBottom + 8;
      const bottom = tile.h - PRINT_EDGE;
      const amplitude = Math.min(tile.h * 0.012, bottom - top - 4);
      if (amplitude >= 4) {
        const x0 = Math.min(...cells.map((cell) => cell.x));
        const x1 = Math.max(...cells.map((cell) => cell.x + cell.w));
        context.globalAlpha = 0.45;
        context.strokeStyle = frame.sub;
        context.lineWidth = 4;
        wave(context, x0, (top + bottom) / 2, x1 - x0, amplitude, 8);
      }
    } else {
      // 바다 — 물결 윗선 아래를 채워 종이 끝까지 흘려보냅니다. 인화 때 가장자리가 잘려도
      // 바다는 남고, 맨 아래 글자(날짜 도장)보다 밑에서 시작합니다.
      const floor =
        Math.max(cellsBottom, ...zones.filter((z) => z.y + z.h > cellsBottom).map((z) => z.y + z.h)) + 10;
      const depth = Math.min(tile.h * 0.026, (tile.h - floor) * 0.62);
      if (depth > 12) {
        const swell = Math.min(tile.h * 0.006, depth * 0.3);
        const seaY = tile.h - depth;
        const cycles = 6;
        const step = tile.w / (cycles * 2);
        const crest = () => {
          context.beginPath();
          context.moveTo(0, seaY);
          for (let i = 0; i < cycles * 2; i += 1) {
            context.quadraticCurveTo(
              step * (i + 0.5),
              seaY + (i % 2 === 0 ? -swell : swell) * 2,
              step * (i + 1),
              seaY,
            );
          }
        };
        crest();
        context.lineTo(tile.w, tile.h);
        context.lineTo(0, tile.h);
        context.closePath();
        context.globalAlpha = 0.3;
        context.fillStyle = frame.sub;
        context.fill();
        crest();
        context.globalAlpha = 0.55;
        context.strokeStyle = frame.sub;
        context.lineWidth = 3;
        context.stroke();
      }
    }
    // 코랄 물결 한 줄 — 문구·도장을 가로지르지 않는 빈 띠에
    const spot = footWave(tile, cells, zones, title, tile.h * 0.012, 5);
    if (spot) {
      context.globalAlpha = 0.6;
      context.strokeStyle = frame.accent;
      context.lineWidth = 5;
      wave(context, spot.x0, spot.y, spot.x1 - spot.x0, spot.amplitude, spot.cycles + 1);
    }
    context.restore();

    // 물거품 방울
    context.save();
    context.strokeStyle = frame.sub;
    context.lineWidth = 2;
    for (let i = 0; i < 10; i += 1) {
      const radius = Math.min(tile.w, tile.h) * (0.008 + rand(i + 29) * 0.02);
      const spot = freeSpot(tile, cells, zones, i + 5, i + 17, radius + 6);
      if (!spot) continue;
      context.globalAlpha = 0.2 + rand(i + 3) * 0.3;
      context.beginPath();
      context.arc(spot[0], spot[1], radius, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
  },
  cell: (context, frame, cell) => {
    outlineCell(context, cell, frame.photoRadius, frame.sub, 3, 0.8);
    // 우하단 불가사리 — 통통한 별(안쪽 반지름을 크게)이라 별밤의 뾰족 별과 구분됩니다.
    context.save();
    context.fillStyle = frame.accent;
    flatStar(context, cell.x + cell.w - 24, cell.y + cell.h - 24, 17, 0.62, -Math.PI / 2 + 0.3);
    context.globalAlpha = 0.6;
    context.fillStyle = frame.paper;
    context.beginPath();
    context.arc(cell.x + cell.w - 24, cell.y + cell.h - 24, 3.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
  },
};

// ── 어텀 리프 ────────────────────────────────────────────────────────
// 바람 곡선을 따라 흐르는 낙엽(은행잎+갸름한 잎). 발치엔 잎이 쌓입니다.
const autumn: Painter = {
  tile: (context, frame, tile, _title, cells, reserved, slots) => {
    const zones = zonesOf(slots, reserved);

    // 바람 흐름선 두 줄 — 글자 자리를 지나는 토막은 건너뜁니다.
    context.save();
    context.strokeStyle = frame.sub;
    context.lineWidth = 2.5;
    context.lineCap = "round";
    context.globalAlpha = 0.4;
    strokeClear(
      context,
      cubicPoints(
        [-tile.w * 0.02, tile.h * 0.16],
        [tile.w * 0.3, tile.h * 0.05],
        [tile.w * 0.6, tile.h * 0.22],
        [tile.w * 1.02, tile.h * 0.1],
      ),
      zones,
      12,
    );
    context.globalAlpha = 0.3;
    strokeClear(
      context,
      cubicPoints(
        [-tile.w * 0.02, tile.h * 0.88],
        [tile.w * 0.35, tile.h * 0.97],
        [tile.w * 0.65, tile.h * 0.82],
        [tile.w * 1.02, tile.h * 0.93],
      ),
      zones,
      12,
    );
    context.restore();

    // 흩날리는 잎 — 은행잎(노랑기)과 갸름한 잎(적갈)을 섞습니다. 글자 위에는 내려앉지 않게 합니다.
    context.save();
    const colors = [frame.accent, frame.sub, "#d9922e"];
    for (let i = 0; i < 13; i += 1) {
      const size = Math.min(tile.w, tile.h) * (0.018 + rand(i + 41) * 0.026);
      const spot = freeSpot(tile, cells, zones, i + 2, i + 13, size + 6);
      if (!spot) continue;
      context.globalAlpha = 0.35 + rand(i + 7) * 0.4;
      context.fillStyle = colors[i % colors.length];
      if (i % 2 === 0) ginkgo(context, spot[0], spot[1], size, rand(i + 23) * Math.PI * 2);
      else leaf(context, spot[0], spot[1], size, rand(i + 23) * Math.PI);
    }
    context.restore();
  },
  cell: (context, frame, cell, index) => {
    outlineCell(context, cell, frame.photoRadius, frame.ink, 2, 0.4);
    // 사진 아래변에 낙엽이 내려앉음 — 홀짝 컷의 좌우를 바꿔 손맛을 냅니다.
    const left = index % 2 === 0;
    const x = left ? cell.x + 24 : cell.x + cell.w - 24;
    context.save();
    context.fillStyle = frame.accent;
    ginkgo(context, x, cell.y + cell.h - 6, 15, left ? -0.5 : 0.5);
    context.globalAlpha = 0.85;
    context.fillStyle = "#d9922e";
    leaf(context, x + (left ? 22 : -22), cell.y + cell.h - 4, 11, left ? 0.7 : -0.7);
    context.restore();
  },
};

// ── 윈터 스노우 ──────────────────────────────────────────────────────
// 눈 결정 + 내리는 눈 + 발치 눈언덕. 사진 위변엔 눈이 소복이 쌓입니다.
const snow: Painter = {
  tile: (context, frame, tile, _title, cells, reserved, slots) => {
    // 발치 눈언덕 — 겹친 반원 두 개
    context.save();
    context.fillStyle = "#ffffff";
    context.globalAlpha = 0.75;
    context.beginPath();
    context.arc(tile.w * 0.28, tile.h * 1.05, tile.h * 0.1, Math.PI, 0);
    context.fill();
    context.beginPath();
    context.arc(tile.w * 0.72, tile.h * 1.07, tile.h * 0.13, Math.PI, 0);
    context.fill();
    context.restore();

    // 눈 결정 — 큰 것 몇 개는 또렷하게, 나머지는 흐리게. 글자 위에 얹히지 않게 비켜 놓습니다.
    const zones = zonesOf(slots, reserved);
    context.save();
    context.strokeStyle = frame.accent;
    for (let i = 0; i < 7; i += 1) {
      const big = i < 3;
      const radius =
        Math.min(tile.w, tile.h) * (big ? 0.03 + rand(i + 27) * 0.015 : 0.016 + rand(i + 27) * 0.01);
      const spot = freeSpot(tile, cells, zones, i + 4, i + 15, radius + 8);
      if (!spot) continue;
      context.globalAlpha = big ? 0.55 : 0.3;
      context.lineWidth = big ? 2.5 : 1.8;
      snowflake(context, spot[0], spot[1], radius);
    }
    context.restore();

    // 내리는 눈(점)
    context.save();
    context.fillStyle = "#ffffff";
    for (let i = 0; i < 18; i += 1) {
      context.globalAlpha = 0.4 + rand(i + 9) * 0.45;
      context.beginPath();
      context.arc(rand(i + 6) * tile.w, rand(i + 19) * tile.h, 2 + rand(i + 33) * 2.6, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  },
  cell: (context, frame, cell) => {
    outlineCell(context, cell, frame.photoRadius, frame.sub, 2.5, 0.6);
    // 사진 위변에 쌓인 눈 — 이 프레임의 개성 포인트. 둥근 모서리를 피해 안쪽만 덮습니다.
    const inset = frame.photoRadius + 6;
    const x0 = cell.x + inset;
    const x1 = cell.x + cell.w - inset;
    const capDepth = Math.min(cell.h * 0.06, 15);
    context.save();
    context.fillStyle = "#ffffff";
    context.globalAlpha = 0.92;
    context.beginPath();
    context.moveTo(x0, cell.y);
    const bumps = 4;
    const bw = (x1 - x0) / bumps;
    for (let i = 0; i < bumps; i += 1) {
      context.quadraticCurveTo(
        x0 + bw * (i + 0.5),
        cell.y + capDepth * (0.9 + rand(i + 3) * 0.5),
        x0 + bw * (i + 1),
        cell.y + capDepth * 0.22,
      );
    }
    context.lineTo(x1, cell.y);
    context.closePath();
    context.fill();
    context.restore();
  },
};

// ── 스타리 나이트 ────────────────────────────────────────────────────
// 남색 밤하늘: 초승달 + 별 + 유성. 포레스트(숲의 밤)와 달리 하늘만 가득합니다.
const starry: Painter = {
  tile: (context, frame, tile, title, cells, reserved, slots) => {
    const unit = Math.min(tile.w, tile.h);
    const zones = zonesOf(slots, reserved);
    // 달과 유성은 머리글 양옆의 빈 하늘에 둡니다. 예전에는 종이 비율로 놓아서 달이 사진에
    // 반쯤 가리고, 유성은 꼬리만 삐져나와 엉뚱한 선처럼 보였습니다. 자리가 없으면(이름이 길면) 뺍니다.
    const sky = headRoom(tile, cells, zones, title);
    const taken = [...zones];

    // 초승달 — 머리글 오른쪽
    if (sky.right) {
      const radius = Math.min(unit * 0.052, sky.right.w / 2 - 4, sky.right.h / 2 - 4);
      if (radius >= unit * 0.028) {
        const x = sky.right.x + sky.right.w / 2;
        const y = sky.right.y + sky.right.h / 2;
        context.save();
        context.fillStyle = frame.accent;
        context.globalAlpha = 0.9;
        crescent(context, x, y, radius);
        context.restore();
        taken.push({ x: x - radius, y: y - radius, w: radius * 2, h: radius * 2 });
      }
    }

    // 유성 — 머리글 왼쪽. 사선 꼬리 끝에 반짝 하나
    if (sky.left) {
      const length = Math.min(unit * 0.14, sky.left.w - 16, (sky.left.h - 16) / 0.42);
      if (length >= unit * 0.07) {
        const rise = length * 0.42;
        const sx = sky.left.x + (sky.left.w - length) / 2;
        const sy = sky.left.y + (sky.left.h + rise) / 2;
        context.save();
        context.strokeStyle = frame.accent;
        context.lineCap = "round";
        context.lineWidth = 2.5;
        context.globalAlpha = 0.65;
        context.beginPath();
        context.moveTo(sx + length, sy - rise);
        context.lineTo(sx, sy);
        context.stroke();
        context.globalAlpha = 0.95;
        context.fillStyle = frame.accent;
        sparkle(context, sx, sy, unit * 0.016);
        context.restore();
        taken.push({ x: sx - 12, y: sy - rise - 6, w: length + 24, h: rise + 18 });
      }
    }

    // 별 — 반짝(4갈래)과 점별을 섞습니다. 글자·달·유성 위에는 뿌리지 않습니다.
    context.save();
    for (let i = 0; i < 16; i += 1) {
      const bright = i % 3 === 0;
      const size = bright ? unit * (0.012 + rand(i + 35) * 0.014) : 1.6 + rand(i + 47) * 2;
      const spot = freeSpot(tile, cells, taken, i + 8, i + 21, size + 6);
      if (!spot) continue;
      context.globalAlpha = bright ? 0.75 : 0.4;
      context.fillStyle = bright ? frame.accent : frame.sub;
      if (bright) sparkle(context, spot[0], spot[1], size);
      else {
        context.beginPath();
        context.arc(spot[0], spot[1], size, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.restore();
  },
  cell: (context, frame, cell, index) => {
    outlineCell(context, cell, frame.photoRadius, frame.accent, 2.5, 0.75);
    context.save();
    context.fillStyle = frame.accent;
    sparkle(context, cell.x + cell.w - 20, cell.y + 20, 12);
    // 컷마다 좌하단 점별 개수를 달리해 밤하늘이 이어지는 느낌을 줍니다.
    context.globalAlpha = 0.7;
    for (let i = 0; i <= index % 3; i += 1) {
      context.beginPath();
      context.arc(cell.x + 16 + i * 12, cell.y + cell.h - 14 - (i % 2) * 8, 2.2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  },
};

// ── 콘페티 팝 ────────────────────────────────────────────────────────
// 머리엔 깃발 가랜드, 사방엔 색종이 조각. 졸업식·입학식·생일에 씁니다.
const CONFETTI_COLORS = ["#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#9b7fd4"];

const confetti: Painter = {
  tile: (context, frame, tile, _title, cells, reserved, slots) => {
    const zones = zonesOf(slots, reserved);
    // 가랜드 두 줄 — 위 모서리에서 교차로 처집니다. 이름·영문 문구에 닿는 깃발은 빼서,
    // 가랜드가 글자 양옆으로 늘어진 모양이 됩니다(예전에는 깃발이 글자 밑에 깔렸습니다).
    context.save();
    context.strokeStyle = frame.sub;
    bunting(context, -tile.w * 0.02, tile.h * 0.015, tile.w * 0.55, tile.h * 0.055, tile.h * 0.03, CONFETTI_COLORS, 6, zones);
    bunting(context, tile.w * 0.45, tile.h * 0.055, tile.w * 1.02, tile.h * 0.015, tile.h * 0.03, CONFETTI_COLORS.slice(2), 6, zones);
    context.restore();

    // 흩날리는 색종이 — 사각·원·길쭉한 리본 조각을 섞습니다.
    context.save();
    for (let i = 0; i < 26; i += 1) {
      const s = Math.min(tile.w, tile.h) * (0.008 + rand(i + 29) * 0.012);
      const spot = freeSpot(tile, cells, zones, i + 3, i + 17, s * 1.6 + 5);
      if (!spot) continue;
      context.globalAlpha = 0.4 + rand(i + 11) * 0.45;
      context.fillStyle = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      context.save();
      context.translate(spot[0], spot[1]);
      context.rotate(rand(i + 41) * Math.PI);
      if (i % 3 === 0) context.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
      else if (i % 3 === 1) {
        context.beginPath();
        context.arc(0, 0, s * 0.8, 0, Math.PI * 2);
        context.fill();
      } else context.fillRect(-s * 1.6, -s * 0.32, s * 3.2, s * 0.64);
      context.restore();
    }
    context.restore();
  },
  cell: (context, frame, cell, index) => {
    outlineCell(context, cell, frame.photoRadius, frame.accent, 5, 0.9);
    // 위 모서리에 색종이 서너 조각 — 컷마다 좌우를 바꿉니다.
    const left = index % 2 === 0;
    const cx = left ? cell.x + 16 : cell.x + cell.w - 16;
    context.save();
    for (let i = 0; i < 4; i += 1) {
      context.fillStyle = CONFETTI_COLORS[(i + index) % CONFETTI_COLORS.length];
      context.save();
      context.translate(cx + (left ? 1 : -1) * i * 11, cell.y + 12 + (i % 2) * 12);
      context.rotate(rand(i + index * 7 + 3) * Math.PI);
      const s = 5.5;
      if (i % 2 === 0) context.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
      else {
        context.beginPath();
        context.arc(0, 0, s * 0.75, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    }
    context.restore();
  },
};

// ── 칠판 낙서 ────────────────────────────────────────────────────────
// 나무 테두리를 두른 초록 칠판에 분필 낙서. 사진도 분필로 그린 칸 안에 붙입니다.
const chalk: Painter = {
  tile: (context, frame, tile, _title, cells, reserved, slots) => {
    // 나무 테두리 — 바깥 진한 갈색 + 안쪽 하이라이트
    const border = Math.round(Math.min(tile.w, tile.h) * 0.028);
    context.save();
    context.strokeStyle = "#8a5a33";
    context.lineWidth = border;
    context.strokeRect(border / 2, border / 2, tile.w - border, tile.h - border);
    context.strokeStyle = "#b07c4a";
    context.lineWidth = 3;
    context.strokeRect(border + 1.5, border + 1.5, tile.w - border * 2 - 3, tile.h - border * 2 - 3);
    context.restore();

    // 분필 낙서 — 글자·기호를 낮은 알파로 흩뿌립니다. 진짜 글자(이름·문구·도장) 자리는 비웁니다.
    const zones = zonesOf(slots, reserved);
    context.save();
    context.font = `400 30px ${FONT_STACKS.hand}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const scribbles = ["ABC", "1+1=2", "★", "♬", "?!", "가나다"];
    for (let i = 0; i < scribbles.length; i += 1) {
      const spot = freeSpot(tile, cells, zones, i + 5, i + 16, 44, 0.08);
      if (!spot) continue;
      context.save();
      context.translate(spot[0], spot[1]);
      context.rotate((rand(i + 31) - 0.5) * 0.5);
      context.globalAlpha = 0.3 + rand(i + 43) * 0.2;
      context.fillStyle = i % 3 === 0 ? frame.accent : frame.ink;
      context.fillText(scribbles[i], 0, 0);
      context.restore();
    }
    // 분필 가루 점점이
    context.fillStyle = frame.ink;
    for (let i = 0; i < 12; i += 1) {
      context.globalAlpha = 0.1 + rand(i + 53) * 0.15;
      context.beginPath();
      context.arc(rand(i + 61) * tile.w, rand(i + 71) * tile.h, 1.5 + rand(i + 83) * 2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  },
  cell: (context, frame, cell, index) => {
    // 분필로 두 번 그은 칸 — 흰 선 위에 노랑 분필을 살짝 어긋나게 겹칩니다.
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = frame.ink;
    context.lineWidth = 3;
    context.globalAlpha = 0.85;
    chalkRect(context, cell.x - 3, cell.y - 3, cell.w + 6, cell.h + 6, 5, index * 13 + 1);
    context.strokeStyle = frame.accent;
    context.lineWidth = 2;
    context.globalAlpha = 0.5;
    chalkRect(context, cell.x - 6, cell.y - 6, cell.w + 12, cell.h + 12, 6, index * 29 + 7);
    // 우하단 분필 별
    context.globalAlpha = 0.8;
    context.strokeStyle = frame.accent;
    context.lineWidth = 2.5;
    const sx = cell.x + cell.w - 20;
    const sy = cell.y + cell.h - 20;
    context.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? 12 : 5;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      if (i === 0) context.moveTo(sx + r * Math.cos(a), sy + r * Math.sin(a));
      else context.lineTo(sx + r * Math.cos(a), sy + r * Math.sin(a));
    }
    context.closePath();
    context.stroke();
    context.restore();
  },
};

// ── 사계절 ───────────────────────────────────────────────────────────
// 네 컷이 곧 봄·여름·가을·겨울입니다. 컷마다 그 계절의 빛깔과 표식을 두르고, 바탕도 컷
// 둘레에서 그 계절 색으로 은은히 물듭니다. 한 해를 함께 보낸 반을 기념하는 프레임이라
// "사계절 내내" 라는 문구가 그림으로도 읽히게 했습니다.
const SEASONS = [
  { label: "봄", soft: "#ffd6e2", mid: "#ffb0c8", main: "#f47da5" },
  { label: "여름", soft: "#c8eedb", mid: "#9fe2c3", main: "#2fb287" },
  { label: "가을", soft: "#ffdcae", mid: "#ffc680", main: "#ee8a31" },
  { label: "겨울", soft: "#d3e5fb", mid: "#b0d0f8", main: "#5f98de" },
];

/**
 * 장식이 인화물에 직접 쓰는 글자. 합성기가 이 글자들의 폰트 조각을 미리 받습니다 —
 * 캔버스는 안 받은 글자를 오류 없이 기본 글꼴로 그려 버리기 때문입니다.
 */
export const DECOR_GLYPHS = SEASONS.map((season) => season.label).join("");

/** 벚꽃 한 송이 — 끝이 살짝 갈라진 꽃잎 다섯 장. */
function cherryBlossom(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  petal: string,
  core: string,
) {
  context.save();
  context.translate(x, y);
  context.fillStyle = petal;
  for (let i = 0; i < 5; i += 1) {
    context.save();
    context.rotate((Math.PI * 2 * i) / 5);
    context.beginPath();
    context.moveTo(0, -r * 0.1);
    context.bezierCurveTo(r * 0.66, -r * 0.28, r * 0.52, -r * 1.04, r * 0.13, -r * 0.99);
    context.lineTo(0, -r * 0.8);
    context.lineTo(-r * 0.13, -r * 0.99);
    context.bezierCurveTo(-r * 0.52, -r * 1.04, -r * 0.66, -r * 0.28, 0, -r * 0.1);
    context.closePath();
    context.fill();
    context.restore();
  }
  context.fillStyle = core;
  context.beginPath();
  context.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

/** 해 — 동그라미에 짧은 햇살 여덟 가닥. */
function sunIcon(context: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  context.save();
  context.fillStyle = color;
  context.strokeStyle = color;
  context.lineWidth = Math.max(2, r * 0.2);
  context.lineCap = "round";
  context.beginPath();
  context.arc(x, y, r * 0.46, 0, Math.PI * 2);
  context.fill();
  for (let i = 0; i < 8; i += 1) {
    const angle = (Math.PI / 4) * i;
    context.beginPath();
    context.moveTo(x + Math.cos(angle) * r * 0.72, y + Math.sin(angle) * r * 0.72);
    context.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    context.stroke();
  }
  context.restore();
}

/** 계절 표식 하나(벚꽃·해·은행잎·눈 결정). r 은 표식이 들어갈 원의 반지름입니다. */
function seasonIcon(context: CanvasRenderingContext2D, index: number, x: number, y: number, r: number) {
  const which = index % 4;
  const season = SEASONS[which];
  context.save();
  if (which === 0) cherryBlossom(context, x, y, r, season.main, "#ffd24a");
  else if (which === 1) sunIcon(context, x, y, r, "#ffb21f");
  else if (which === 2) {
    context.fillStyle = season.main;
    ginkgo(context, x, y - r * 0.04, r * 1.02, -0.22);
  } else {
    context.strokeStyle = season.main;
    context.lineWidth = Math.max(2, r * 0.19);
    snowflake(context, x, y, r * 0.98);
  }
  context.restore();
}

/** 흰 동그라미 딱지 위에 계절 표식 — 사진 귀퉁이에 붙입니다. */
function seasonBadge(context: CanvasRenderingContext2D, index: number, x: number, y: number, r: number) {
  context.save();
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(x, y, r, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = SEASONS[index % 4].main;
  context.lineWidth = Math.max(2, r * 0.11);
  context.stroke();
  context.restore();
  seasonIcon(context, index, x, y, r * 0.6);
}

const seasons: Painter = {
  tile: (context, _frame, _tile, _title, cells) => {
    // 컷 둘레가 그 계절 색으로 물듭니다(가운데는 사진이 덮으므로 가장자리만 보입니다).
    const tint = (x: number, y: number, radius: number, color: string) => {
      const glow = context.createRadialGradient(x, y, radius * 0.25, x, y, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, `${color}00`);
      context.fillStyle = glow;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    if (cells.length === 1) {
      // 단컷: 한 장의 네 귀퉁이가 각각 한 계절입니다.
      const cell = cells[0];
      const radius = Math.min(cell.w, cell.h) * 0.62;
      [
        [cell.x, cell.y],
        [cell.x + cell.w, cell.y],
        [cell.x, cell.y + cell.h],
        [cell.x + cell.w, cell.y + cell.h],
      ].forEach(([x, y], index) => tint(x, y, radius, SEASONS[index].soft));
      return;
    }
    cells.forEach((cell, index) => {
      tint(cell.x + cell.w / 2, cell.y + cell.h / 2, Math.hypot(cell.w, cell.h) * 0.66, SEASONS[index % 4].soft);
    });
  },
  cell: (context, frame, cell, index, _tile, count) => {
    const unit = Math.min(cell.w, cell.h);

    if (count === 1) {
      // 단컷: 네 계절 빛깔이 이어지는 테두리 + 네 귀퉁이 표식.
      const ring = context.createLinearGradient(cell.x, cell.y, cell.x + cell.w, cell.y + cell.h);
      SEASONS.forEach((season, i) => ring.addColorStop(i / 3, season.main));
      context.save();
      context.strokeStyle = ring;
      context.lineWidth = 9;
      roundedRect(context, cell.x, cell.y, cell.w, cell.h, frame.photoRadius);
      context.stroke();
      context.restore();
      const r = unit * 0.052;
      const inset = r * 0.32; // 인화지 가장자리(잘리는 여백)로 나가지 않게 살짝 안쪽으로
      [
        [cell.x + inset, cell.y + inset],
        [cell.x + cell.w - inset, cell.y + inset],
        [cell.x + inset, cell.y + cell.h - inset],
        [cell.x + cell.w - inset, cell.y + cell.h - inset],
      ].forEach(([x, y], i) => seasonBadge(context, i, x, y, r));
      return;
    }

    const season = SEASONS[index % 4];
    outlineCell(context, cell, frame.photoRadius, season.main, 7);

    // 오른쪽 위 — 계절 표식 딱지. 위로는 사진 밖으로 반쯤 걸치되, 옆으로는 사진 폭을 넘지
    // 않습니다: 사진 바깥 옆 여백은 인화지 가장자리라 프린터가 잘라낼 수 있습니다.
    const r = clampTo(unit * 0.085, 22, 46);
    seasonBadge(context, index, cell.x + cell.w - r - 3, cell.y + r * 0.45, r);

    // 왼쪽 위 — 계절 이름표
    const size = clampTo(unit * 0.072, 20, 38);
    context.save();
    context.font = `800 ${size}px ${FONT_STACKS.sans}`;
    const tagHeight = size * 1.56;
    const tagWidth = context.measureText(season.label).width + size * 1.2;
    const tagX = cell.x + size * 0.5;
    const tagY = cell.y + size * 0.5;
    context.fillStyle = season.main;
    roundedRect(context, tagX, tagY, tagWidth, tagHeight, tagHeight / 2);
    context.fill();
    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(season.label, tagX + tagWidth / 2, tagY + tagHeight / 2 + size * 0.04);
    context.restore();
  },
  lettering: (context, _frame, _tile, boxes) => {
    // 들머리 글 밑에 네 계절 빛깔 형광펜을 한 줄 긋습니다("사계절 내내"를 색으로도 읽히게).
    context.save();
    for (const line of boxes.leadLines) {
      const size = boxes.leadSize;
      const pad = size * 0.22;
      const height = size * 0.4;
      const top = line.y + line.h / 2 + size * 0.1;
      const marker = context.createLinearGradient(line.x - pad, 0, line.x + line.w + pad, 0);
      SEASONS.forEach((season, i) => marker.addColorStop(i / 3, season.mid));
      context.fillStyle = marker;
      context.globalAlpha = 0.9;
      roundedRect(context, line.x - pad, top, line.w + pad * 2, height, height / 2);
      context.fill();
    }
    context.restore();

    if (boxes.ornament) {
      // 주제 아래 한 줄: 봄 · 여름 · 가을 · 겨울
      const r = Math.min(boxes.ornament.h * 0.36, boxes.mainSize * 0.24);
      const gap = r * 3.2;
      const cx = boxes.ornament.x + boxes.ornament.w / 2;
      const cy = boxes.ornament.y + boxes.ornament.h * 0.58;
      for (let i = 0; i < 4; i += 1) seasonIcon(context, i, cx + (i - 1.5) * gap, cy, r);
      return;
    }
    // 아래에 자리가 없으면 글자 양옆으로 둘씩 나눠 세웁니다(가로로 넓은 띠).
    const r = boxes.mainSize * 0.3;
    const side = (boxes.mainArea.w - boxes.main.w) / 2;
    if (side < r * 6.6) return;
    const cy = boxes.main.y + boxes.main.h / 2;
    const left = boxes.main.x - r * 2.1;
    const right = boxes.main.x + boxes.main.w + r * 2.1;
    seasonIcon(context, 0, left - r * 3, cy, r);
    seasonIcon(context, 1, left, cy, r);
    seasonIcon(context, 2, right, cy, r);
    seasonIcon(context, 3, right + r * 3, cy, r);
  },
};

// ── 메리 크리스마스 ──────────────────────────────────────────────────
// 깊은 빨강 바탕에 크림·금. 사진마다 꼬마전구 줄을 걸고 귀퉁이에 호랑가시·별을 붙입니다.
// 윈터 스노우(하늘빛 바탕에 눈)와는 색도 소재도 겹치지 않게 했습니다.
const XMAS = {
  cream: "#fff4dc",
  gold: "#ffd35c",
  green: "#2f9a63",
  leaf: "#1f7a4d",
  berry: "#e8424a",
  wire: "#123a2a",
  wood: "#8a5a33",
};
const BULBS = ["#ffd35c", "#ff6161", "#58d08e", "#6db8ff", "#fff4dc"];

/** 오려 붙인 그림: 크림색 테두리를 먼저 두르고 그 위에 색을 칠합니다. parts 의 각 조각은 [경로, 색]. */
function cutout(context: CanvasRenderingContext2D, edge: number, parts: [() => void, string][]) {
  context.save();
  context.lineJoin = "round";
  context.lineCap = "round";
  context.strokeStyle = XMAS.cream;
  context.lineWidth = edge;
  for (const [path] of parts) {
    path();
    context.stroke();
  }
  for (const [path, fill] of parts) {
    context.fillStyle = fill;
    path();
    context.fill();
  }
  context.restore();
}

/** 호랑가시 잎 하나의 경로 — 뿌리(x,y)에서 angle 방향으로 뻗고, 양옆에 가시 셋. */
function hollyLeafPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  width: number,
  angle: number,
) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.beginPath();
  context.moveTo(0, 0);
  context.quadraticCurveTo(length * 0.05, -width * 0.32, length * 0.2, -width * 0.46);
  context.quadraticCurveTo(length * 0.34, -width * 0.2, length * 0.5, -width * 0.52);
  context.quadraticCurveTo(length * 0.64, -width * 0.2, length * 0.8, -width * 0.42);
  context.quadraticCurveTo(length * 0.9, -width * 0.14, length, 0);
  context.quadraticCurveTo(length * 0.9, width * 0.14, length * 0.8, width * 0.42);
  context.quadraticCurveTo(length * 0.64, width * 0.2, length * 0.5, width * 0.52);
  context.quadraticCurveTo(length * 0.34, width * 0.2, length * 0.2, width * 0.46);
  context.quadraticCurveTo(length * 0.05, width * 0.32, 0, 0);
  context.closePath();
  context.restore();
}

/** 호랑가시 가지 — 잎 둘에 빨간 열매 셋. s 는 전체 크기의 반쯤. */
function holly(context: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const berry = (bx: number, by: number) => () => {
    context.beginPath();
    context.arc(bx, by, s * 0.24, 0, Math.PI * 2);
  };
  cutout(context, s * 0.26, [
    [() => hollyLeafPath(context, x, y, s * 1.5, s * 0.95, Math.PI + 0.42), XMAS.leaf],
    [() => hollyLeafPath(context, x, y, s * 1.5, s * 0.95, -0.42), XMAS.green],
    [berry(x - s * 0.2, y + s * 0.04), XMAS.berry],
    [berry(x + s * 0.22, y + s * 0.08), XMAS.berry],
    [berry(x, y + s * 0.36), XMAS.berry],
  ]);
  // 잎맥과 열매의 반짝임
  context.save();
  context.strokeStyle = "rgba(255,255,255,.38)";
  context.lineWidth = Math.max(1.2, s * 0.05);
  context.lineCap = "round";
  for (const angle of [Math.PI + 0.42, -0.42]) {
    context.beginPath();
    context.moveTo(x + Math.cos(angle) * s * 0.22, y + Math.sin(angle) * s * 0.22);
    context.lineTo(x + Math.cos(angle) * s * 1.2, y + Math.sin(angle) * s * 1.2);
    context.stroke();
  }
  context.fillStyle = "rgba(255,255,255,.7)";
  for (const [bx, by] of [
    [x - s * 0.27, y - s * 0.03],
    [x + s * 0.15, y + s * 0.01],
    [x - s * 0.07, y + s * 0.29],
  ]) {
    context.beginPath();
    context.arc(bx, by, s * 0.07, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

/** 금빛 별 딱지. */
function goldStar(context: CanvasRenderingContext2D, x: number, y: number, r: number, turn = 0) {
  const path = () => {
    context.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 === 0 ? r : r * 0.46;
      const angle = (Math.PI / 5) * i - Math.PI / 2 + turn;
      const px = x + radius * Math.cos(angle);
      const py = y + radius * Math.sin(angle);
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
  };
  cutout(context, r * 0.36, [[path, XMAS.gold]]);
}

/** 트리 딱지 — 세 단 나무 + 꼭대기 별 + 방울. s 는 높이의 반. */
function xmasTree(context: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const tier = (apex: number, base: number, half: number) => () => {
    context.beginPath();
    context.moveTo(x, y + apex * s);
    context.lineTo(x + half * s, y + base * s);
    context.lineTo(x - half * s, y + base * s);
    context.closePath();
  };
  const trunk = () => {
    context.beginPath();
    context.rect(x - s * 0.13, y + s * 0.7, s * 0.26, s * 0.26);
  };
  cutout(context, s * 0.2, [
    [trunk, XMAS.wood],
    [tier(-0.02, 0.74, 0.78), XMAS.leaf],
    [tier(-0.42, 0.28, 0.6), XMAS.green],
    [tier(-0.8, -0.18, 0.42), "#3fb377"],
  ]);
  context.save();
  const baubles: [number, number, string][] = [
    [-0.16, -0.3, XMAS.gold],
    [0.2, 0.08, XMAS.berry],
    [-0.3, 0.14, XMAS.cream],
    [0.06, 0.5, XMAS.gold],
    [0.44, 0.58, XMAS.cream],
    [-0.42, 0.56, XMAS.berry],
  ];
  for (const [dx, dy, color] of baubles) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x + dx * s, y + dy * s, s * 0.075, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
  goldStar(context, x, y - s * 0.84, s * 0.2);
}

/** 선물 상자 딱지 — 초록 상자에 금 리본. s 는 크기의 반쯤. */
function giftBox(context: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const box = () => {
    context.beginPath();
    context.rect(x - s * 0.74, y - s * 0.22, s * 1.48, s * 1.06);
  };
  const lid = () => {
    context.beginPath();
    context.rect(x - s * 0.86, y - s * 0.52, s * 1.72, s * 0.36);
  };
  const loop = (side: number) => () => {
    context.beginPath();
    context.ellipse(x + side * s * 0.3, y - s * 0.74, s * 0.3, s * 0.19, side * -0.5, 0, Math.PI * 2);
  };
  cutout(context, s * 0.22, [
    [box, XMAS.green],
    [lid, "#3fb377"],
    [loop(-1), XMAS.gold],
    [loop(1), XMAS.gold],
  ]);
  context.save();
  context.fillStyle = XMAS.gold;
  context.fillRect(x - s * 0.15, y - s * 0.52, s * 0.3, s * 1.36);
  context.beginPath();
  context.arc(x, y - s * 0.68, s * 0.13, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

/** 꼬마전구 줄 — 살짝 처진 전선에 전구가 아래로 매달립니다. */
function stringLights(
  context: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  y: number,
  sag: number,
  count: number,
  phase: number,
  scale: number,
) {
  const middle = (x0 + x1) / 2;
  const at = (t: number) => {
    const u = 1 - t;
    return {
      x: u * u * x0 + 2 * u * t * middle + t * t * x1,
      y: u * u * y + 2 * u * t * (y + sag) + t * t * y,
    };
  };
  context.save();
  context.strokeStyle = XMAS.wire;
  context.lineWidth = 2.8 * scale;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(x0, y);
  context.quadraticCurveTo(middle, y + sag, x1, y);
  context.stroke();
  const bulbW = 6.6 * scale;
  const bulbH = 9.6 * scale;
  for (let i = 0; i < count; i += 1) {
    const p = at((i + 0.5) / count);
    const color = BULBS[(i + phase) % BULBS.length];
    const cy = p.y + bulbH * 1.12;
    // 불빛이 둘레로 번집니다
    const reach = bulbH * 2.7;
    const halo = context.createRadialGradient(p.x, cy, 0, p.x, cy, reach);
    halo.addColorStop(0, `${color}8c`);
    halo.addColorStop(1, `${color}00`);
    context.fillStyle = halo;
    context.fillRect(p.x - reach, cy - reach, reach * 2, reach * 2);
    // 소켓 → 전구 → 반짝임
    context.fillStyle = XMAS.wire;
    context.fillRect(p.x - bulbW * 0.45, p.y - scale, bulbW * 0.9, bulbH * 0.5);
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(p.x, cy, bulbW, bulbH, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "rgba(255,255,255,.78)";
    context.beginPath();
    context.ellipse(p.x - bulbW * 0.32, cy - bulbH * 0.34, bulbW * 0.24, bulbH * 0.28, 0, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

const xmas: Painter = {
  tile: (context, _frame, tile, title, cells, _reserved, slots) => {
    const unit = Math.min(tile.w, tile.h);

    // 가운데가 살짝 밝고 귀퉁이로 갈수록 깊어지는 빨강(종이 비율을 따라 타원으로)
    context.save();
    context.translate(tile.w / 2, tile.h / 2);
    context.scale(tile.w / 2, tile.h / 2);
    const depth = context.createRadialGradient(0, 0, 0.15, 0, 0, 1.42);
    depth.addColorStop(0, "rgba(255,150,130,.13)");
    depth.addColorStop(0.55, "rgba(255,150,130,0)");
    depth.addColorStop(1, "rgba(48,0,10,.38)");
    context.fillStyle = depth;
    context.fillRect(-1, -1, 2, 2);
    context.restore();

    // 내리는 눈(아주 옅게 — 글자 밑에 깔려도 거슬리지 않을 만큼)
    context.save();
    context.fillStyle = "#ffffff";
    for (let i = 0; i < 46; i += 1) {
      context.globalAlpha = 0.1 + rand(i + 5) * 0.24;
      context.beginPath();
      context.arc(rand(i + 2) * tile.w, rand(i + 31) * tile.h, unit * (0.0032 + rand(i + 17) * 0.005), 0, Math.PI * 2);
      context.fill();
    }
    context.restore();

    // 눈 결정과 금빛 반짝임은 **글자 자리와 사진 자리를 피해** 놓습니다.
    // 아무 데나 뿌리면 대부분 사진에 가려 안 보이고, 남은 것은 글자 틈에 끼어 지저분합니다.
    const taken: Rect[] = cells.map((cell) => ({ ...cell }));
    const reserve = (slot: TextSlot) => {
      const width = slot.maxWidth ?? tile.w * 0.8;
      taken.push({ x: slot.x - width / 2, y: slot.y - slot.size * 0.85, w: width, h: slot.size * 1.7 });
    };
    reserve(title);
    if (slots) [slots.tagline, slots.caption, slots.stamp].forEach(reserve);
    // 실제로 찍히는 글자 상자 — 긴 글이 두 줄로 나뉘면 위 어림보다 커집니다.
    slots?.boxes.forEach((box) => taken.push({ ...box }));
    const free = (x: number, y: number, pad: number) =>
      x > PRINT_EDGE * 0.6 &&
      x < tile.w - PRINT_EDGE * 0.6 &&
      y > PRINT_EDGE * 0.6 &&
      y < tile.h - PRINT_EDGE * 0.6 &&
      !taken.some((r) => x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad);
    const scatter = (count: number, seed: number, pad: number) => {
      const spots: [number, number][] = [];
      for (let k = 0; spots.length < count && k < count * 40; k += 1) {
        const x = rand(seed + k * 2) * tile.w;
        const y = rand(seed + k * 2 + 1) * tile.h;
        // 서로 너무 가까우면 뭉쳐 보이므로 띄엄띄엄 놓습니다.
        if (free(x, y, pad) && !spots.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < unit * 0.14)) spots.push([x, y]);
      }
      return spots;
    };

    // 귀퉁이 딱지(트리·선물·별·호랑가시) 자리를 먼저 잡아 두고, 반짝임이 그 위에 얹히지 않게 합니다.
    const stickers: (() => void)[] = [];
    const place = (x: number, y: number, half: number, draw: () => void) => {
      // 글이 길어 딱지 자리까지 차면 딱지를 뺍니다(예: 긴 영문 문구가 이름 양옆의 별 밑으로 들어올 때).
      // (half 는 반짝임을 띄워 둘 넉넉한 자리라, 겹침은 딱지 몸통 크기로만 봅니다 — 이름 바로 옆의 별은 남깁니다.)
      const body = half * 0.6;
      if (overlaps(slots?.boxes ?? [], x - body, y - body, body * 2, body * 2)) return;
      taken.push({ x: x - half, y: y - half, w: half * 2, h: half * 2 });
      stickers.push(draw);
    };
    const top = Math.min(...cells.map((cell) => cell.y));
    const bottom = Math.max(...cells.map((cell) => cell.y + cell.h));
    const leftEdge = Math.min(...cells.map((cell) => cell.x));
    if (leftEdge > tile.w * 0.15) {
      // 글자가 왼쪽 기둥에 모이는 모양(가로 4컷 띠): 기둥 머리에 호랑가시, 발치에 트리·선물
      const cx = title.x;
      const column = (slots?.boxes ?? []).filter((box) => box.x < cx + 60 && box.x + box.w > cx - 60);
      const headRoom = Math.min(title.y - title.size * 0.8, ...column.map((box) => box.y - 6)) - PRINT_EDGE;
      if (headRoom > unit * 0.07) {
        const s = Math.min(unit * 0.07, headRoom * 0.42);
        place(cx, PRINT_EDGE + headRoom * 0.52, s * 1.5, () => holly(context, cx, PRINT_EDGE + headRoom * 0.52, s));
      }
      const footTop = slots ? slots.stamp.y + slots.stamp.size : tile.h * 0.8;
      const footRoom = tile.h - PRINT_EDGE - footTop;
      if (footRoom > unit * 0.07) {
        const s = Math.min(unit * 0.06, footRoom * 0.46);
        const y = footTop + footRoom * 0.5;
        place(cx - s * 1.05, y, s * 1.1, () => xmasTree(context, cx - s * 1.05, y, s));
        place(cx + s * 1.05, y, s * 1.1, () => giftBox(context, cx + s * 1.05, y + s * 0.26, s * 0.72));
      }
    } else {
      // 사진 아래 여백의 양 끝(날짜 도장 옆): 왼쪽 트리, 오른쪽 선물
      const band = tile.h - PRINT_EDGE - bottom;
      if (band > unit * 0.1) {
        const s = Math.min(unit * 0.062, band * 0.3);
        const y = tile.h - PRINT_EDGE - s * 1.12;
        const inset = PRINT_EDGE + s * 0.95;
        place(inset, y, s * 1.1, () => xmasTree(context, inset, y, s));
        place(tile.w - inset, y, s * 1.1, () => giftBox(context, tile.w - inset, y + s * 0.3, s * 0.74));
      }
      // 사진 위 여백의 양 끝: 금빛 별 하나씩(이름 양옆)
      const head = top - PRINT_EDGE;
      if (head > unit * 0.09) {
        const r = Math.min(unit * 0.032, head * 0.2);
        const y = PRINT_EDGE + head * 0.42;
        const inset = PRINT_EDGE + r * 1.2;
        place(inset, y, r * 1.5, () => goldStar(context, inset, y, r, -0.2));
        place(tile.w - inset, y, r * 1.5, () => goldStar(context, tile.w - inset, y, r, 0.2));
      }
    }

    // (두 번의 뿌리기는 난수 씨앗을 멀리 떼어 둡니다 — 가까우면 같은 자리를 다시 뽑습니다.)
    context.save();
    context.strokeStyle = "#ffffff";
    context.lineWidth = 2;
    context.globalAlpha = 0.16;
    scatter(4, 61, unit * 0.045).forEach(([x, y], i) => {
      const radius = unit * (0.022 + rand(i + 83) * 0.014);
      snowflake(context, x, y, radius);
      taken.push({ x: x - radius, y: y - radius, w: radius * 2, h: radius * 2 });
    });
    context.restore();

    context.save();
    context.fillStyle = XMAS.gold;
    scatter(8, 9001, unit * 0.03).forEach(([x, y], i) => {
      context.globalAlpha = 0.55 + rand(i + 91) * 0.45;
      sparkle(context, x, y, unit * (0.011 + rand(i + 67) * 0.015));
    });
    context.restore();

    stickers.forEach((draw) => draw());
  },
  cell: (context, frame, cell, index, tile) => {
    const unit = Math.min(cell.w, cell.h);
    const scale = clampTo(unit / 316, 1, 2.2);

    // 크림색 카드 테두리
    outlineCell(context, cell, frame.photoRadius, XMAS.cream, 6 * Math.min(scale, 1.5));

    // 사진 위변에 꼬마전구 줄
    const count = Math.max(5, Math.round(cell.w / (64 * scale)));
    stringLights(context, cell.x + 3, cell.x + cell.w - 3, cell.y + 3 * scale, unit * 0.05, count, index * 2, scale);

    // 아래 귀퉁이 딱지 — 컷마다 좌우와 그림을 바꿉니다. 옆으로는 인화지 가장자리(프린터가
    // 잘라내는 여백)를 넘지 않게 안쪽으로 당깁니다. 아래로는 사진 밖에 반쯤 걸쳐도 됩니다.
    const s = clampTo(unit * 0.085, 22, 58);
    const left = index % 2 === 0;
    const isHolly = index % 4 === 0 || index % 4 === 3;
    const half = isHolly ? s * 1.66 : s * 0.86;
    const x = clampTo(
      left ? cell.x + s * 0.55 : cell.x + cell.w - s * 0.55,
      PRINT_EDGE + half,
      tile.w - PRINT_EDGE - half,
    );
    const y = cell.y + cell.h - s * 0.5;
    if (isHolly) holly(context, x, y, s);
    else goldStar(context, x, y - s * 0.1, s * 0.72, left ? -0.18 : 0.18);
  },
};

// ── 기본(장식 없는 프레임용) ─────────────────────────────────────────
const plain: Painter = {
  tile: (context, frame, tile) => {
    const radius = Math.min(tile.w, tile.h) * 0.11;
    context.save();
    context.globalAlpha = 0.5;
    context.fillStyle = frame.mat;
    context.beginPath();
    context.arc(radius * 0.6, radius * 0.55, radius, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(tile.w - radius * 0.5, tile.h - radius * 0.35, radius * 1.3, 0, Math.PI * 2);
    context.fill();
    context.restore();
  },
};

const PAINTERS: Record<Frame["decor"], Painter> = {
  plain,
  classic: mono,
  arcade,
  riso,
  film,
  soda,
  blossom,
  forest,
  kraft,
  sticker: stickerDecor,
  ocean,
  autumn,
  snow,
  starry,
  confetti,
  chalk,
  seasons,
  xmas,
};

/** 조각 바탕색을 칠하고 프레임 장식을 얹습니다(사진 아래). */
export function paintTile(
  context: CanvasRenderingContext2D,
  frame: Frame,
  tile: Tile,
  title: TextSlot,
  cells: LayoutCell[],
  reserved: Reserved = [],
  slots: TextSlots | null = null,
) {
  context.fillStyle = frame.paper;
  context.fillRect(0, 0, tile.w, tile.h);
  PAINTERS[frame.decor].tile(context, frame, tile, title, cells, reserved, slots);
}

/** 사진 한 칸을 그린 직후의 장식(테두리·테이프·번호 등). */
/** 이 프레임의 장식이 조각 좌우 가장자리에서 차지하는 폭(없으면 0) */
export function decorInset(frame: Frame, tile: Tile) {
  return PAINTERS[frame.decor].inset?.(tile) ?? 0;
}

export function paintCell(
  context: CanvasRenderingContext2D,
  frame: Frame,
  cell: LayoutCell,
  index: number,
  tile: Tile,
  count = 4,
  zones: Rect[] = [],
  cells: LayoutCell[] = [],
) {
  PAINTERS[frame.decor].cell?.(context, frame, cell, index, tile, count, zones, cells);
}

/** 고정 문구 둘레의 장식(밑줄·문구 아래 한 줄·양옆 표식 등). 글자를 쓰기 **전에** 부릅니다. */
export function paintLettering(
  context: CanvasRenderingContext2D,
  frame: Frame,
  tile: Tile,
  boxes: LetteringBoxes,
) {
  PAINTERS[frame.decor].lettering?.(context, frame, tile, boxes);
}
