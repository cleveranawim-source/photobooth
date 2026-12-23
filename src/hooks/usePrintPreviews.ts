import { useEffect, useState } from "react";
import type { Frame, Layout } from "../types";
import { cellRatio } from "../config/layouts";
import { composePrint, makeSampleShots } from "../lib/compose";

/**
 * 레이아웃·프레임 선택 칸에 넣을 작은 인화물 미리보기를 만듭니다.
 *
 * 근사한 그림을 따로 그리지 않고 **실제 합성기를 축소 배율로 돌립니다.**
 * 앱 화면 색이 프레임을 따라가지 않는 구조라 이 그림이 유일한 단서인데,
 * 근사치를 쓰면 장식을 손볼 때마다 고를 때 본 것과 인화물이 어긋나기 때문입니다.
 */
const PREVIEW_SCALE = 0.22;

// 샘플 사진은 (장수, 비율) 조합마다 한 번만 만들어 재사용합니다.
const sampleCache = new Map<string, string[]>();
const samplesFor = (count: number, ratio: number) => {
  const key = `${count}@${ratio.toFixed(3)}`;
  const cached = sampleCache.get(key);
  if (cached) return cached;
  const shots = makeSampleShots(count, ratio);
  sampleCache.set(key, shots);
  return shots;
};

export const framePreviewKey = (key: string) => `F:${key}`;

/**
 * 한 번 만든 미리보기는 (프레임 · 모양 · 문구 · 날짜) 조합으로 기억해 둡니다.
 *
 * 키오스크는 같은 조합을 하루 종일 되풀이해 보여 줍니다 — 손님마다 모양을 고르면 그 모양으로
 * 프레임 열일곱 장을 다시 그리는데, 앞 손님이 이미 본 조합이면 다시 합성할 까닭이 없습니다.
 * 기억해 둔 것은 프레임 화면이 뜨는 순간 한꺼번에 채워지고, 처음 보는 조합만 새로 그립니다.
 */
const previewCache = new Map<string, string>();
const PREVIEW_CACHE_LIMIT = 240;
const remember = (key: string, url: string) => {
  previewCache.set(key, url);
  // 문구를 바꿀 때마다 새 조합이 쌓이므로 오래된 것부터 버립니다(Map 은 넣은 순서를 지킵니다).
  while (previewCache.size > PREVIEW_CACHE_LIMIT) {
    previewCache.delete(previewCache.keys().next().value as string);
  }
};

type Input = {
  /** 미리보기를 만들 프레임들(프레임 화면·시작 화면 샘플용) */
  frames: Frame[];
  layout: Layout;
  title: string;
  tagline: string;
  caption: string;
  /**
   * 미리보기가 화면에 보이는 동안만 true. 꺼져 있으면 새로 그리지 않고 가진 것을 그대로 둡니다 —
   * 완성 화면에서 문구를 한 글자 칠 때마다 보이지도 않는 열일곱 장을 다시 합성하지 않게.
   */
  enabled?: boolean;
};

export function usePrintPreviews({ frames, layout, title, tagline, caption, enabled = true }: Input) {
  const [previews, setPreviews] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // 날짜 도장이 그림에 들어가므로 날이 바뀌면 다시 그립니다(밤새 켜 둔 키오스크).
    const day = new Date().toDateString();
    // 고른 모양으로 프레임마다 한 장씩. (모양 고르기는 실루엣을 쓰므로 모양별 미리보기는 없습니다.)
    const jobs = frames.map((item) => ({
      key: framePreviewKey(item.key),
      frame: item,
      // 로고·고정 문구 프레임은 이름·문구를 안 쓰므로, 문구가 달라도 같은 그림입니다.
      cacheKey: (item.logo || item.lettering?.lead
        ? [item.key, layout.key, day]
        : [item.key, layout.key, day, title, tagline, caption]
      ).join("\u0001"),
    }));

    // 기억해 둔 것으로 **통째로 갈아 끼웁니다.** 앞에 고른 모양의 그림을 남겨 두면, 모양을 바꾼 직후
    // 프레임 화면에 옛 모양 그림이 잠깐 보였다가 하나씩 바뀝니다. 없는 칸은 구조만 그린 자리표시가 메웁니다.
    const ready: Record<string, string> = {};
    for (const job of jobs) {
      const hit = previewCache.get(job.cacheKey);
      if (hit) ready[job.key] = hit;
    }
    setPreviews(ready);

    void (async () => {
      for (const job of jobs) {
        if (cancelled) return;
        if (ready[job.key]) continue;
        try {
          const url = await composePrint({
            images: samplesFor(layout.cells.length, cellRatio(layout)),
            frame: job.frame,
            layout,
            title,
            tagline,
            caption,
            scale: PREVIEW_SCALE,
            quality: 0.82,
          });
          remember(job.cacheKey, url);
          if (cancelled) return;
          // 하나씩 채워 넣어 먼저 만들어진 것부터 보이게 합니다.
          setPreviews((previous) => ({ ...previous, [job.key]: url }));
        } catch {
          // 미리보기 실패는 조용히 넘어갑니다 — 자리에는 구조만 그린 대체 그림이 남습니다.
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, frames, layout, title, tagline, caption]);

  return previews;
}
