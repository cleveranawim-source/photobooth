import type { Frame, Layout, TextSlot } from "../types";

/**
 * 선택 칸에 들어가는 인화물 미리보기.
 * 실제 합성기를 축소 배율로 돌린 그림(usePrintPreviews)이 오면 그걸 보여주고,
 * 아직 만들어지기 전에는 아래 SVG 자리표시로 구조만 먼저 보여줍니다.
 */
export function PrintPreview({
  layout,
  frame,
  src,
  alt,
}: {
  layout: Layout;
  frame: Frame;
  src?: string;
  alt: string;
}) {
  if (src) return <img className="layout-thumb" src={src} alt={alt} />;
  return <LayoutThumb layout={layout} frame={frame} />;
}

/** 합성 전에 잠깐 보여주는 자리표시 — 칸 위치와 색만 대강 흉내 냅니다. */
function LayoutThumb({ layout, frame }: { layout: Layout; frame: Frame }) {
  const width = layout.paper.w * 300;
  const height = layout.paper.h * 300;

  const textBar = (slot: TextSlot, color: string, widthRatio: number, opacity: number, key: string) => {
    const barWidth = Math.min((slot.maxWidth ?? layout.tile.w) * widthRatio, layout.tile.w * 0.62);
    return (
      <rect
        key={key}
        x={slot.x - barWidth / 2}
        y={slot.y - slot.size * 0.42}
        width={barWidth}
        height={slot.size * 0.84}
        rx={slot.size * 0.3}
        fill={color}
        opacity={opacity}
      />
    );
  };

  return (
    <svg className="layout-thumb" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <rect x="0" y="0" width={width} height={height} fill={frame.paper} />
      {layout.tiles.map((tile, tileIndex) => (
        <g key={tileIndex} transform={`translate(${tile.x} ${tile.y})`}>
          {layout.cells.map((cell, cellIndex) => (
            <rect
              key={cellIndex}
              x={cell.x}
              y={cell.y}
              width={cell.w}
              height={cell.h}
              rx={Math.max(4, frame.photoRadius)}
              fill={frame.mat}
            />
          ))}
          {textBar(layout.title, frame.ink, 0.72, 0.9, "title")}
          {textBar(layout.tagline, frame.accent, 0.5, 1, "tagline")}
          {textBar(layout.caption, frame.ink, 0.6, 0.75, "caption")}
          {textBar(layout.stamp, frame.sub, 0.44, 0.6, "stamp")}
        </g>
      ))}
      {layout.cut && layout.tiles.length > 1 && (
        <line
          x1={layout.cut === "vertical" ? width / 2 : 10}
          y1={layout.cut === "vertical" ? 10 : height / 2}
          x2={layout.cut === "vertical" ? width / 2 : width - 10}
          y2={layout.cut === "vertical" ? height - 10 : height / 2}
          stroke={frame.sub}
          strokeWidth="6"
          strokeDasharray="24 18"
          opacity="0.7"
        />
      )}
    </svg>
  );
}

/** 프레임 색 조합만 압축해 보여주는 작은 표식 — 목록이 길어지는 관리자 화면용. */
export function FrameSwatch({ frame }: { frame: Frame }) {
  return (
    <span className="frame-swatch" style={{ background: frame.paper, borderColor: frame.mat }}>
      <span style={{ background: frame.mat }} />
      <span style={{ background: frame.accent }} />
      <span style={{ background: frame.ink }} />
    </span>
  );
}

/**
 * 레이아웃 고르기용 빈 인화지 — 사진 칸이 어떻게 놓이는지만 보여줍니다.
 * 합성 썸네일은 프레임 색·장식까지 섞여 있어 "모양"을 고르는 자리에서는 오히려 읽기 어려웠습니다.
 *
 * 종이 자체(흰 바탕·그림자)는 CSS 가 그립니다(.layout-shape) — 여기서는 사진 칸과 자르는 선만.
 * 크기는 용지 인치 × 화면 배율(--inch)이라, 4×6 을 세운 종이와 눕힌 종이가 같은 배율로 놓입니다.
 * 자르는 선 끝의 가위는 "여기를 잘라 둘이 나눠 갖는다"는 뜻입니다.
 */
export function LayoutShape({ layout }: { layout: Layout }) {
  const width = layout.paper.w * 300;
  const height = layout.paper.h * 300;
  const vertical = layout.cut === "vertical";
  return (
    <svg
      className="layout-shape"
      viewBox={`0 0 ${width} ${height}`}
      style={{ ["--pw" as string]: layout.paper.w, ["--ph" as string]: layout.paper.h }}
      aria-hidden="true"
    >
      {layout.tiles.map((tile, tileIndex) => (
        <g key={tileIndex} transform={`translate(${tile.x} ${tile.y})`}>
          {layout.cells.map((cell, cellIndex) => (
            <rect
              key={cellIndex}
              className="shape-cell"
              x={cell.x}
              y={cell.y}
              width={cell.w}
              height={cell.h}
              rx="12"
            />
          ))}
        </g>
      ))}
      {layout.cut && layout.tiles.length > 1 && (
        <g className="shape-cut">
          <line
            x1={vertical ? width / 2 : 150}
            y1={vertical ? 150 : height / 2}
            x2={vertical ? width / 2 : width - 36}
            y2={vertical ? height - 36 : height / 2}
          />
          {/* 가위 — 손잡이 고리 둘과 날 둘. 선이 시작하는 쪽 가장자리에, 날이 선을 향하게 둡니다. */}
          <g transform={vertical ? `translate(${width / 2} 78)` : `translate(78 ${height / 2}) rotate(-90)`}>
            <circle cx="-22" cy="-26" r="19" />
            <circle cx="22" cy="-26" r="19" />
            <path d="M-11 -11 L16 44 M11 -11 L-16 44" />
          </g>
        </g>
      )}
    </svg>
  );
}
