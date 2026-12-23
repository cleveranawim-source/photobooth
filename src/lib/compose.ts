import type { Frame, Layout, TextSlot } from "../types";
import { FONT_STACKS } from "../config/frames";
import { drawCover, loadImage, roundedRect } from "./canvas";
import { DECOR_GLYPHS, decorInset, paintCell, paintLettering, paintTile, type LetteringBoxes } from "./decor";

// 인화용 합성기. 레이아웃(칸 위치)과 프레임(색·장식)만 보고 그리므로,
// 새 레이아웃·프레임을 추가할 때 이 파일은 건드리지 않아도 됩니다.

/**
 * 300dpi 면 인쇄에는 충분하지만, 저장해서 폰으로 확대해 보는 화질을 위해 2배로 그립니다.
 * 촬영도 이 배율에 맞춰 잡으므로(capture 의 targetWidth) 사진은 1:1 로 들어갑니다 — 무손실.
 */
const SUPERSAMPLE = 2;
const DPI = 300;

/**
 * 캔버스는 아직 안 받은 웹폰트로 그리라고 하면 **조용히 기본 폰트로 떨어집니다**(오류도 없음).
 * 그래서 그리기 전에 실제로 찍을 글자를 넘겨 필요한 서브셋까지 확실히 받아 둡니다.
 * (구글 서브셋 폰트는 unicode-range 로 쪼개져 있어, 쓰는 글자를 알려줘야 그 조각을 받습니다.)
 */
async function ensurePrintFonts(sample: string) {
  if (!document.fonts?.load) return;
  const faces = Object.values(FONT_STACKS).map((stack) => `800 52px ${stack}`);
  // 영문 문구는 700 굵기로 찍습니다. 본문 글꼴은 굵기마다 파일이 따로라 이것도 받아 둬야
  // 합니다 — 안 받으면 그 줄만 기본 글꼴로 나오는데, 화면에서 이미 쓴 굵기라 우연히 받아져
  // 있을 때가 많아 평소엔 티가 안 나다가 오프라인 첫 인화에서만 어긋납니다.
  faces.push(`700 52px ${FONT_STACKS.sans}`);
  try {
    await Promise.all(faces.map((face) => document.fonts.load(face, sample)));
  } catch {
    // 폰트를 못 받아도 기본 글꼴로 그립니다 — 인화 자체가 막히면 안 되니까요.
  }
}

const dateStamp = () =>
  new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );

type TextStyle = {
  font: string;
  weight: number;
  color: string;
  tracking?: number;
  plate?: boolean;
  /** 두 줄이 될 때 자라는 방향. "up" 이면 마지막 줄이 제자리를 지키고 위로 쌓입니다(바로 밑에 다른 글이 붙어 있는 이름용). */
  grow?: "up";
};

/** 글자가 자리보다 길 때 줄여도 되는 한계(원래 크기 대비). 이보다 더 길면 그때 가로로 좁힙니다. */
const MIN_SHRINK = 0.5;
/** 한 줄로 맞춘 크기가 원래의 이 비율보다 작아질 때만 두 줄로 나누는 것을 따져 봅니다. */
const WRAP_BELOW = 0.8;
/** 두 줄로 나눴을 때 글자가 이만큼은 커져야 나눕니다 — 조금 커지자고 줄을 늘리지는 않습니다. */
const WRAP_GAIN = 1.2;
/** 두 줄일 때의 줄 간격(글자 크기 대비) */
const WRAP_LEADING = 1.2;

/** 여러 줄을 **같은 크기로** 자리(maxWidth)에 맞춥니다. 넘치면 글자 크기를 줄이고, 자간도 따라 줄입니다. */
function fitLines(context: CanvasRenderingContext2D, lines: string[], slot: TextSlot, style: TextStyle) {
  const limit = slot.maxWidth ?? Infinity;
  const floor = slot.size * MIN_SHRINK;
  let size = slot.size;
  let widths: number[] = [];
  context.save();
  for (let pass = 0; pass < 4; pass += 1) {
    context.font = `${style.weight} ${size}px ${style.font}`;
    // letterSpacing 은 Safari 17.4+/Chrome 지원. 미지원 기기에서는 조용히 무시됩니다.
    if (style.tracking) context.letterSpacing = `${(style.tracking * size) / slot.size}px`;
    widths = lines.map((line) => context.measureText(line).width);
    const widest = Math.max(...widths);
    if (widest <= limit || size <= floor || pass === 3) break;
    size = Math.max(floor, size * (limit / widest) * 0.995);
  }
  context.restore();
  return { size, widths };
}

/**
 * 글 한 덩이를 자리에 맞춥니다. 길면 **글자 크기를 줄여서** 맞추고(예전에는 fillText 의 maxWidth 에만
 * 맡겨서 긴 이름이 가로로만 찌그러져 홀쭉해졌습니다), 그래도 너무 작아지는 자리(maxLines 2)에서는
 * 낱말 사이에서 두 줄로 나눕니다. 낱말 중간에서는 끊지 않습니다.
 * 반환값의 lines[].y 는 각 줄의 가운데 높이, width 는 실제로 차지하는 폭입니다.
 */
function fitText(context: CanvasRenderingContext2D, text: string, slot: TextSlot, style: TextStyle) {
  let lines = [text];
  let fit = fitLines(context, lines, slot, style);
  if ((slot.maxLines ?? 1) >= 2 && fit.size < slot.size * WRAP_BELOW) {
    const words = text.trim().split(/\s+/);
    let best: { lines: string[]; fit: ReturnType<typeof fitLines>; spread: number } | null = null;
    for (let i = 1; i < words.length; i += 1) {
      const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      const candidate = fitLines(context, pair, slot, style);
      // 글자가 가장 커지는 자리에서 나누고, 크기가 같으면 두 줄 길이가 비슷한 쪽을 고릅니다.
      const spread = Math.abs(candidate.widths[0] - candidate.widths[1]);
      const bigger = !best || candidate.size > best.fit.size + 0.01;
      const tie = best && Math.abs(candidate.size - best.fit.size) <= 0.01 && spread < best.spread;
      if (bigger || tie) best = { lines: pair, fit: candidate, spread };
    }
    if (best && best.fit.size >= fit.size * WRAP_GAIN) {
      lines = best.lines;
      fit = best.fit;
    }
  }
  const limit = slot.maxWidth ?? Infinity;
  const widths = fit.widths.map((width) => Math.min(width, limit));
  const leading = fit.size * WRAP_LEADING;
  const span = (lines.length - 1) * leading;
  const first = style.grow === "up" ? slot.y - span : slot.y - span / 2;
  return {
    size: fit.size,
    tracking: style.tracking ? (style.tracking * fit.size) / slot.size : 0,
    lines: lines.map((line, i) => ({ text: line, y: first + i * leading })),
    width: Math.max(...widths),
    top: first,
    bottom: first + span,
  };
}

/** 라벨판(스티커처럼 글자 밑에 까는 흰 판)의 자리 — 줄이 늘면 그만큼 키가 커집니다. */
const plateRect = (slot: TextSlot, fit: ReturnType<typeof fitText>): Band => {
  const w = fit.width + slot.size * 0.9;
  const h = slot.size * 1.6 + (fit.bottom - fit.top);
  return { x: slot.x - w / 2, y: (fit.top + fit.bottom) / 2 - h / 2, w, h };
};

/**
 * 글이 실제로 차지하는 상자(라벨판이 있으면 라벨판). 장식이 비켜 갈 자리로 넘깁니다.
 * 위아래는 글자 크기의 ±0.56 — 한글은 이보다 얕지만 y·g 같은 로마자 꼬리까지 덮는 값입니다.
 */
function textBox(context: CanvasRenderingContext2D, text: string, slot: TextSlot, style: TextStyle): Band | null {
  if (!text.trim()) return null;
  const fit = fitText(context, text, slot, style);
  if (style.plate) return plateRect(slot, fit);
  return {
    x: slot.x - fit.width / 2,
    y: fit.top - fit.size * 0.56,
    w: fit.width,
    h: fit.bottom - fit.top + fit.size * 1.12,
  };
}

function drawText(context: CanvasRenderingContext2D, text: string, slot: TextSlot, options: TextStyle) {
  if (!text.trim()) return;
  const fit = fitText(context, text, slot, options);
  context.save();
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `${options.weight} ${fit.size}px ${options.font}`;
  if (fit.tracking) context.letterSpacing = `${fit.tracking}px`;

  // 알록달록한 바탕에서는 글자만 얹으면 안 읽혀, 흰 라벨판을 깔아 줍니다(스티커처럼).
  if (options.plate) {
    const plate = plateRect(slot, fit);
    context.save();
    context.fillStyle = "#ffffff";
    context.strokeStyle = "#1a1a1a";
    context.lineWidth = Math.max(2, slot.size * 0.085);
    context.lineJoin = "round";
    roundedRect(context, plate.x, plate.y, plate.w, plate.h, Math.min(plate.h, slot.size * 1.6) * 0.38);
    context.fill();
    context.stroke();
    context.restore();
  }

  context.fillStyle = options.color;
  // maxWidth 는 마지막 안전장치입니다(크기를 한계까지 줄이고도 넘칠 때만 가로로 좁힙니다).
  fit.lines.forEach((line) => context.fillText(line.text, slot.x, line.y, slot.maxWidth));
  context.restore();
}

type Band = { x: number; y: number; w: number; h: number };

/**
 * 사진이 없는 빈 띠(위·아래·왼쪽·오른쪽)를 **넓은 순으로** 돌려줍니다.
 * 로고 자리를 레이아웃마다 따로 정하지 않아도 되도록, 남는 공간이 큰 쪽부터 씁니다
 * (세로 스트립이면 주제는 발치, 행사 태그는 머리 쪽).
 *
 * 조각 가장자리에 닿는 변은 안쪽으로 물립니다 — **인화지 테두리 2~3mm 는 프린터가
 * 늘 잘라냅니다**(가장자리 없는 인쇄의 오버스프레이). 실제 인화물에서 하단 로고가
 * 잘려 나온 적이 있어 넣은 여백입니다.
 */
function emptyBands(layout: Layout, gutter = 0): Band[] {
  const cells = layout.cells;
  const x0 = Math.min(...cells.map((c) => c.x));
  const y0 = Math.min(...cells.map((c) => c.y));
  const x1 = Math.max(...cells.map((c) => c.x + c.w));
  const y1 = Math.max(...cells.map((c) => c.y + c.h));
  const safe = Math.min(layout.paper.w, layout.paper.h) * DPI * 0.04;

  // gutter: 사진과 맞닿는 변에서 띄울 간격. 그림(로고)은 제 여백을 갖고 있어 0 으로 두고,
  // 글자는 사진에 바짝 붙으면 답답해 보여 조금 띄웁니다.
  const trim = (b: Band): Band => {
    const left = b.x <= 0 ? safe : gutter;
    const right = b.x + b.w >= layout.tile.w ? safe : gutter;
    const top = b.y <= 0 ? safe : gutter;
    const bottom = b.y + b.h >= layout.tile.h ? safe : gutter;
    return { x: b.x + left, y: b.y + top, w: b.w - left - right, h: b.h - top - bottom };
  };

  return [
    { x: 0, y: 0, w: layout.tile.w, h: y0 },
    { x: 0, y: y1, w: layout.tile.w, h: layout.tile.h - y1 },
    { x: 0, y: 0, w: x0, h: layout.tile.h },
    { x: x1, y: 0, w: layout.tile.w - x1, h: layout.tile.h },
  ]
    .map(trim)
    .filter((b) => b.w > 0 && b.h > 0)
    .sort((a, b) => b.w * b.h - a.w * a.h);
}

/**
 * 띠 안에 그림을 비율 그대로 최대한 크게 넣습니다. **띠와 그림의 방향이 어긋나면 눕힙니다.**
 *
 * 가로로 긴 로고를 세로로 긴 띠(가로 4컷 띠 ×2 의 왼쪽 여백)에 그냥 넣으면, 폭에 맞춰
 * 줄어들면서 띠 높이의 5분의 1만 쓰고 주제가 안 읽힙니다 — 실측 256×94 vs 띠 272×504.
 * 돌려 넣으면 175×474 로 **넓이가 3.4배**가 되고, 책갈피 모양 인화물의 책등처럼 보입니다.
 *
 * 방향이 맞는 띠(세로 4컷의 발치)에서는 돌리면 오히려 작아지므로 그대로 둡니다.
 */
function drawFit(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  band: Band,
  fill = 0.94,
) {
  const iw = image.naturalWidth;
  const ih = image.naturalHeight;
  const plain = Math.min((band.w * fill) / iw, (band.h * fill) / ih);
  const turned = Math.min((band.w * fill) / ih, (band.h * fill) / iw);

  // 고만고만하게 커지는 정도면 돌리지 않습니다 — 읽기 불편해지는 값만 치릅니다.
  if (turned > plain * 1.15) {
    context.save();
    context.translate(band.x + band.w / 2, band.y + band.h / 2);
    // 위→아래로 읽히는 방향(한국 책등 관행). 이 로고는 [자물쇠 그림][글자] 가로 락업이라
    // 이 방향이어야 자물쇠가 위에 오고, 반대(−90°)면 자물쇠가 발치에 깔려 어색합니다.
    context.rotate(Math.PI / 2);
    context.drawImage(image, (-iw * turned) / 2, (-ih * turned) / 2, iw * turned, ih * turned);
    context.restore();
    return;
  }

  const w = iw * plain;
  const h = ih * plain;
  context.drawImage(image, band.x + (band.w - w) / 2, band.y + (band.h - h) / 2, w, h);
}

const inside = (rect: Band, x: number, y: number) =>
  x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;

// ── 고정 문구(lettering) ─────────────────────────────────────────────
const LINE_HEIGHT = 1.2;

type Lettered = {
  lines: string[];
  size: number;
  /** 글 전체가 차지한 상자 */
  box: Band;
  /** 줄마다의 상자(줄 폭이 서로 다르므로 따로) */
  lineBoxes: Band[];
  ornament: Band | null;
};

/**
 * 문구 덩어리들을 자리(area) 안에 가장 보기 좋게 앉힙니다.
 *
 * 자리가 넓으면 한 줄로 잇고, 좁으면 덩어리마다 줄을 바꿉니다. 한 줄로 이었을 때 글자가
 * 여러 줄일 때의 86% 이상 크기를 유지하면 한 줄을 택합니다 — 조금 작아지더라도 한 줄이
 * 문장으로 읽히기 좋아서입니다. **낱말 중간에서는 절대 끊지 않습니다**(덩어리 경계만).
 *
 * ornament 는 글자 아래 장식 줄의 높이(글자 크기 대비). 그 줄을 넣느라 글자가 10% 넘게
 * 작아지면 줄을 포기합니다(null) — 그러면 장식은 글자 양옆으로 갑니다.
 */
function fitLettering(
  context: CanvasRenderingContext2D,
  chunks: string[],
  font: string,
  weight: number,
  maxSize: number,
  area: Band,
  ornament = 0,
): Lettered {
  const PROBE = 100;
  context.save();
  context.font = `${weight} ${PROBE}px ${font}`;
  const widthOf = (text: string) => context.measureText(text).width / PROBE;
  const joined = chunks.join(" ");
  const joinedWidth = widthOf(joined);
  const widest = Math.max(...chunks.map(widthOf));
  context.restore();

  const roomW = area.w * 0.94;
  const plan = (lineCount: number, emWidth: number, extra: number) =>
    Math.min(maxSize, roomW / emWidth, (area.h * 0.92) / (lineCount * LINE_HEIGHT + extra));

  const chunkWidths = chunks.map(widthOf);
  const pick = (extra: number) => {
    const one = plan(1, joinedWidth, extra);
    const many = plan(chunks.length, widest, extra);
    return chunks.length === 1 || one >= many * 0.86
      ? { lines: [joined], size: one, em: joinedWidth, ems: [joinedWidth] }
      : { lines: chunks, size: many, em: widest, ems: chunkWidths };
  };

  const bare = pick(0);
  const decorated = ornament > 0 ? pick(ornament) : null;
  const useOrnament = !!decorated && decorated.size >= bare.size * 0.9;
  const chosen = useOrnament ? decorated : bare;

  const textHeight = chosen.lines.length * chosen.size * LINE_HEIGHT;
  const ornamentHeight = useOrnament ? chosen.size * ornament : 0;
  const top = area.y + (area.h - textHeight - ornamentHeight) / 2;
  const textWidth = chosen.em * chosen.size;
  const lineHeight = chosen.size * LINE_HEIGHT;
  return {
    lines: chosen.lines,
    size: chosen.size,
    box: { x: area.x + (area.w - textWidth) / 2, y: top, w: textWidth, h: textHeight },
    lineBoxes: chosen.ems.map((em, index) => ({
      x: area.x + (area.w - em * chosen.size) / 2,
      y: top + index * lineHeight,
      w: em * chosen.size,
      h: lineHeight,
    })),
    ornament: useOrnament
      ? { x: area.x, y: top + textHeight, w: area.w, h: ornamentHeight }
      : null,
  };
}

function drawLettering(
  context: CanvasRenderingContext2D,
  lettered: Lettered,
  font: string,
  weight: number,
  color: string,
) {
  context.save();
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `${weight} ${lettered.size}px ${font}`;
  context.fillStyle = color;
  const centerX = lettered.box.x + lettered.box.w / 2;
  lettered.lines.forEach((line, index) => {
    context.fillText(line, centerX, lettered.box.y + (index + 0.5) * lettered.size * LINE_HEIGHT);
  });
  context.restore();
}

/** 날짜 도장이 띠 안에 찍히면 그 줄을 비워 줍니다(도장은 남기고 문구가 비켜 갑니다). */
function clearOfStamp(band: Band, stamp: TextSlot): Band {
  if (!inside(band, stamp.x, stamp.y)) return band;
  const gap = stamp.size * 1.1;
  const middle = band.y + band.h / 2;
  return stamp.y >= middle
    ? { ...band, h: stamp.y - gap - band.y }
    : { ...band, y: stamp.y + gap, h: band.y + band.h - (stamp.y + gap) };
}

export type ComposeInput = {
  images: string[];
  frame: Frame;
  layout: Layout;
  title: string;
  tagline: string;
  caption: string;
  /**
   * 300dpi 대비 배율. 기본 2배는 인화·저장용이고, 선택 화면 썸네일은 0.2 정도로 줄여 씁니다.
   * 썸네일도 **같은 그리기 코드**를 타야 고를 때 본 것과 실제 인화물이 어긋나지 않습니다.
   */
  scale?: number;
  quality?: number;
};

export async function composePrint({
  images,
  frame,
  layout,
  title,
  tagline,
  caption,
  scale = SUPERSAMPLE,
  quality = 0.92,
}: ComposeInput): Promise<string> {
  const stamp = dateStamp();
  // 로고·태그를 못 받아도 인화는 되게 — 그 경우 원래대로 글자를 씁니다.
  const fetchArt = (path?: string) =>
    path ? loadImage(`${import.meta.env.BASE_URL}${path}`).catch(() => null) : Promise.resolve(null);
  const [loaded, logo, badge] = await Promise.all([
    Promise.all(images.slice(0, layout.cells.length).map(loadImage)),
    fetchArt(frame.logo),
    fetchArt(frame.badge),
    // 칠판 낙서 프레임의 분필 글자까지 미리 받습니다 — 서브셋 폰트는 "쓸 글자"를 넘겨야
    // 그 조각을 받고, 안 받은 글자는 조용히 기본 폰트로 떨어집니다.
    ensurePrintFonts(
      [
        title,
        frame.title ?? "",
        tagline,
        tagline.toUpperCase(),
        caption,
        stamp,
        ...(frame.lettering?.lead ?? []),
        ...(frame.lettering?.main ?? []),
        DECOR_GLYPHS,
        "#0123456789ABC+=★♬?!가나다",
      ].join(""),
    ),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(layout.paper.w * DPI * scale);
  canvas.height = Math.round(layout.paper.h * DPI * scale);
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("사진을 만들 수 없습니다.");
  // 아래 그리기 코드는 전부 300dpi 좌표계를 그대로 씁니다.
  context.scale(scale, scale);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  const titleFont = FONT_STACKS[frame.titleFont];
  const bodyFont = FONT_STACKS.sans;
  const monoFont = FONT_STACKS.mono;
  // 넓은 여백부터 주제 → 행사 태그 순으로 씁니다. 그 자리는 장식도 비켜 갑니다.
  // 너무 얇은 띠는 아예 거릅니다 — 가로 4컷 띠 ×2 의 위/아래 여백은 1704×32 라
  // 태그를 넣어봐야 55×30 짜리 점이 됩니다. 알아볼 수 없게 넣느니 빼는 편이 낫습니다
  // (날짜 도장을 로고와 겹칠 때 생략하는 것과 같은 판단).
  const lettering = frame.lettering;
  const shortSide = Math.min(layout.tile.w, layout.tile.h);
  const usable = (logo || lettering ? emptyBands(layout, logo ? 0 : Math.round(shortSide * 0.035)) : []).filter(
    (band) => Math.min(band.w, band.h) >= shortSide * 0.08,
  );
  const logoBand = logo ? (usable[0] ?? null) : null;
  const badgeBand = logo && badge ? (usable[1] ?? null) : null;
  const reserved = [logoBand, badgeBand].filter((b): b is Band => !!b);

  // ── 고정 문구 자리 잡기 ──
  // 주제는 가장 넓은 띠, 들머리는 둘째 띠. 띠가 하나뿐이면(가로 4컷 띠 ×2 의 왼쪽 기둥)
  // 그 안을 위아래로 나눠 들머리 → 주제 순으로 쌓습니다.
  let letteringPlan: { main: Lettered; lead: Lettered | null; boxes: LetteringBoxes } | null = null;
  if (lettering && !logo && usable[0]) {
    const mainFont = FONT_STACKS[lettering.mainFont ?? frame.titleFont];
    const leadFont = FONT_STACKS[lettering.leadFont ?? "hand"];
    const wide = clearOfStamp(usable[0], layout.stamp);
    const second = usable[1] ? clearOfStamp(usable[1], layout.stamp) : null;
    const hasLead = !!lettering.lead?.length;
    const stacked = hasLead && !second;
    const leadArea = !hasLead ? null : (second ?? { ...wide, h: wide.h * 0.36 });
    const mainArea = stacked ? { ...wide, y: wide.y + wide.h * 0.36, h: wide.h * 0.64 } : wide;

    // 글자 크기 기준은 그 레이아웃의 제목·문구 크기에서 가져옵니다(모양마다 여백이 다르므로).
    // 자리가 아주 넉넉한 단컷 폴라로이드에서는 주제를 그만큼 더 키웁니다.
    const base = Math.max(layout.title.size, layout.caption.size);
    const mainMax = Math.max(base * 1.32, mainArea.h * 0.34);
    const scratch = document.createElement("canvas").getContext("2d")!;
    const main = fitLettering(scratch, lettering.main, mainFont, 800, mainMax, mainArea, lettering.ornament ?? 0);
    const lead =
      hasLead && leadArea
        ? fitLettering(scratch, lettering.lead!, leadFont, 700, Math.min(base * 1.1, main.size * 0.86), leadArea)
        : null;
    letteringPlan = {
      main,
      lead,
      boxes: {
        main: main.box,
        mainArea,
        mainSize: main.size,
        lead: lead?.box ?? null,
        leadLines: lead?.lineBoxes ?? [],
        leadSize: lead?.size ?? 0,
        ornament: main.ornament,
      },
    };
  }
  // 이름 자리에 찍을 글 — 프레임이 정해 둔 글이 있으면 그걸 씁니다.
  const titleText = frame.title ?? title;

  // ── 글자 모양과, 글자가 실제로 찍힐 자리 ──
  // 장식이 좌우 가장자리를 차지하는 프레임(필름 구멍)에서는 글자 폭을 그 안쪽으로 좁힙니다.
  const sideInset = decorInset(frame, layout.tile);
  const narrow = (slot: TextSlot): TextSlot => {
    if (!sideInset) return slot;
    const room = 2 * Math.min(slot.x - sideInset, layout.tile.w - sideInset - slot.x);
    return { ...slot, maxWidth: Math.max(40, Math.min(slot.maxWidth ?? room, room)) };
  };
  const slotOf = {
    title: narrow(layout.title),
    tagline: narrow(layout.tagline),
    caption: narrow(layout.caption),
    stamp: narrow(layout.stamp),
  };
  // 재는 쪽(장식이 비켜 갈 자리)과 그리는 쪽이 같은 값을 쓰도록 모양을 한 번만 정합니다.
  const styles = {
    title: { font: titleFont, weight: 800, color: frame.ink, plate: frame.textPlate, grow: "up" },
    tagline: {
      font: bodyFont,
      weight: 700,
      color: frame.accent,
      tracking: Math.max(1, Math.round(layout.tagline.size * 0.14)),
      plate: frame.textPlate,
    },
    caption: { font: titleFont, weight: 800, color: frame.ink, plate: frame.textPlate },
    stamp: { font: monoFont, weight: 600, color: frame.sub, plate: frame.textPlate },
  } satisfies Record<string, TextStyle>;
  const stampText = (tileIndex: number) =>
    layout.tiles.length > 1 ? `${stamp}  ·  #${String(tileIndex + 1).padStart(2, "0")}` : stamp;
  // 날짜 도장은 로고·태그 자리와 겹치면 생략합니다 — 그림을 줄이는 것보다 낫습니다.
  const showStamp = !reserved.some((band) => inside(band, layout.stamp.x, layout.stamp.y));
  const taglineText = tagline.toUpperCase();

  const textBoxes: Band[] = [];
  const claim = (text: string, slot: TextSlot, style: TextStyle) => {
    const box = textBox(context, text, slot, style);
    if (box) textBoxes.push(box);
  };
  if (logo && logoBand) {
    // 로고·태그 자리는 reserved 로 따로 넘어갑니다.
  } else if (letteringPlan) {
    textBoxes.push(letteringPlan.boxes.main);
    if (letteringPlan.boxes.ornament) textBoxes.push(letteringPlan.boxes.ornament);
    if (letteringPlan.boxes.lead) textBoxes.push(letteringPlan.boxes.lead);
    else claim(titleText, slotOf.title, styles.title);
  } else {
    claim(titleText, slotOf.title, styles.title);
    claim(taglineText, slotOf.tagline, styles.tagline);
    claim(caption, slotOf.caption, styles.caption);
  }
  if (showStamp) claim(stampText(0), slotOf.stamp, styles.stamp);
  // 사진 밖으로 삐져나오는 칸 장식(테이프 등)이 비켜 갈 자리
  const zones: Band[] = [...textBoxes, ...reserved];

  layout.tiles.forEach((tile, tileIndex) => {
    context.save();
    context.translate(tile.x, tile.y);
    context.beginPath();
    context.rect(0, 0, layout.tile.w, layout.tile.h);
    context.clip();

    paintTile(context, frame, layout.tile, layout.title, layout.cells, reserved, {
      tagline: layout.tagline,
      caption: layout.caption,
      stamp: layout.stamp,
      boxes: textBoxes,
    });

    layout.cells.forEach((cell, index) => {
      const image = loaded[index];
      context.save();
      roundedRect(context, cell.x, cell.y, cell.w, cell.h, frame.photoRadius);
      context.clip();
      context.fillStyle = frame.mat;
      context.fillRect(cell.x, cell.y, cell.w, cell.h);
      if (image) {
        drawCover(context, image, image.naturalWidth, image.naturalHeight, cell.x, cell.y, cell.w, cell.h);
      }
      context.restore();
      // 사진 위·둘레 장식(테두리·테이프·컷 번호 등)은 클립을 푼 뒤에 그립니다.
      paintCell(context, frame, cell, index, layout.tile, layout.cells.length, zones, layout.cells);
    });

    if (logo && logoBand) {
      // 로고가 주인공인 프레임 — 이름·영문 문구·아래 문구는 생략하고 그림만 넣습니다.
      drawFit(context, logo, logoBand);
      if (badge && badgeBand) drawFit(context, badge, badgeBand);
    } else if (letteringPlan) {
      // 문구가 주인공인 프레임 — 이름·영문 문구·아래 문구 대신 프레임의 글이 들어갑니다.
      const { main, lead, boxes } = letteringPlan;
      // 문구 둘레 장식 먼저 — 글자 밑에 깔리는 것(형광펜 줄)이 있어 글자보다 앞서 그립니다.
      paintLettering(context, frame, layout.tile, boxes);
      if (lead) {
        drawLettering(context, lead, FONT_STACKS[lettering!.leadFont ?? "hand"], 700, frame.ink);
      } else {
        // 들머리가 없는 프레임은 머리 쪽을 평소처럼 씁니다.
        drawText(context, titleText, slotOf.title, styles.title);
      }
      drawLettering(context, main, FONT_STACKS[lettering!.mainFont ?? frame.titleFont], 800, frame.ink);
    } else {
      drawText(context, titleText, slotOf.title, styles.title);
      drawText(context, taglineText, slotOf.tagline, styles.tagline);
      drawText(context, caption, slotOf.caption, styles.caption);
    }

    if (showStamp) {
      context.globalAlpha = 0.7;
      drawText(context, stampText(tileIndex), slotOf.stamp, styles.stamp);
      context.globalAlpha = 1;
    }

    context.restore();
  });

  if (layout.cut && layout.tiles.length > 1) {
    const paperWidth = layout.paper.w * DPI;
    const paperHeight = layout.paper.h * DPI;
    context.save();
    context.strokeStyle = frame.sub;
    context.globalAlpha = 0.7;
    context.lineWidth = 4;
    context.setLineDash([18, 14]);
    context.beginPath();
    if (layout.cut === "vertical") {
      context.moveTo(paperWidth / 2, 18);
      context.lineTo(paperWidth / 2, paperHeight - 18);
    } else {
      context.moveTo(18, paperHeight / 2);
      context.lineTo(paperWidth - 18, paperHeight / 2);
    }
    context.stroke();
    context.restore();
  }

  // 2배 해상도라 0.92 로도 인쇄·확대 화질이 충분하고 파일 크기를 줄입니다.
  return canvas.toDataURL("image/jpeg", quality);
}

/** 카메라 없이 전체 흐름을 둘러볼 때 쓰는 가짜 사진들. */
export function makeSampleShots(count: number, ratio: number) {
  const palettes = [
    ["#f7b3c9", "#814d6a"],
    ["#a8d9d4", "#2b716f"],
    ["#f6cf83", "#8c572e"],
    ["#b9c6ef", "#4c568f"],
    ["#e7b7f0", "#6b3f7a"],
    ["#b6e5b0", "#3f6b3a"],
  ];
  return Array.from({ length: count }, (_, index) => {
    const [background, ink] = palettes[index % palettes.length];
    const width = 900;
    const height = Math.round(width / ratio);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    const cx = width / 2;
    const cy = height * 0.46;
    const head = Math.min(width, height) * 0.22;
    context.fillStyle = "rgba(255,255,255,.45)";
    context.beginPath();
    context.arc(width * 0.24, height * 0.24, head * 0.9, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = ink;
    context.beginPath();
    context.arc(cx, cy, head, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = background;
    context.beginPath();
    context.arc(cx - head * 0.34, cy - head * 0.16, head * 0.1, 0, Math.PI * 2);
    context.arc(cx + head * 0.34, cy - head * 0.16, head * 0.1, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = background;
    context.lineWidth = head * 0.11;
    context.lineCap = "round";
    context.beginPath();
    context.arc(cx, cy + head * 0.12, head * 0.44, 0.2, Math.PI - 0.2);
    context.stroke();
    context.fillStyle = "rgba(255,255,255,.8)";
    context.font = `800 ${Math.round(height * 0.09)}px ${FONT_STACKS.sans}`;
    context.textAlign = "center";
    context.fillText(`SAMPLE ${index + 1}`, cx, height * 0.87);
    return canvas.toDataURL("image/jpeg", 0.9);
  });
}
