import { useEffect, useMemo, useState } from "react";
import type { FilterDef } from "../types";
import { loadImage } from "../lib/canvas";
import { bakePreviewLook, withoutGrain } from "../lib/filterEngine";

/**
 * 필터 고르기 칩에 넣을 작은 썸네일.
 *
 * 이름만 보고는 "블루 아워"가 뭔지 알 수 없어, 같은 그림에 각 필터를 **실제 엔진으로**
 * 입혀 보여줍니다. CSS 필터 근사가 아니라 인화에 쓰는 bakePreviewLook 을 그대로 돌리므로
 * 칩에서 본 색이 곧 결과물의 색입니다.
 *
 *  · 찍기 전(촬영 화면): 그려 둔 얼굴 그림 — 64px 짜리 열몇 장이라 비용은 무시할 수준입니다.
 *  · 찍은 뒤(완성 화면): `photo` 로 **방금 찍은 내 사진**을 넘기면 그 사진에 입혀 보여줍니다.
 *    칩을 하나하나 눌러 보지 않아도(누를 때마다 사진 넉 장을 다시 굽습니다) 내 얼굴에 어떤 필터가
 *    어울리는지 한눈에 비교됩니다.
 */
const SIZE = 64;
/** 사진 썸네일은 조금 더 크게 — 칩 그림이 46px 로 보이므로 2배 밀도 화면에서 또렷하게. */
const PHOTO_SIZE = 96;
// 그린 얼굴 썸네일만 기억해 둡니다. 손님 사진으로 만든 썸네일은 **기억하지 않습니다** —
// 칩이 화면에서 사라지면(다음 손님) 함께 사라져야 합니다.
const cache = new Map<string, string>();

function drawFace(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true })!;
  // 배경(밝은 하늘) · 셔츠(남색) · 얼굴(살색) · 머리(짙은 갈색) · 볼(분홍) — 채널별 커브가
  // 어떻게 갈라지는지 한눈에 드러나는 색들만 골랐습니다.
  context.fillStyle = "#cfe3f2";
  context.fillRect(0, 0, SIZE, SIZE);
  context.fillStyle = "#3f6b8f";
  context.beginPath();
  context.arc(SIZE / 2, SIZE + 6, 26, Math.PI, 0);
  context.fill();
  context.fillStyle = "#e8c3a0";
  context.beginPath();
  context.arc(SIZE / 2, SIZE * 0.47, 17, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#4a3328";
  context.beginPath();
  context.arc(SIZE / 2, SIZE * 0.42, 17.5, Math.PI * 1.05, Math.PI * 1.95);
  context.fill();
  context.fillStyle = "#e59a8a";
  context.beginPath();
  context.arc(SIZE * 0.4, SIZE * 0.53, 3.2, 0, Math.PI * 2);
  context.arc(SIZE * 0.6, SIZE * 0.53, 3.2, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#3a2a22";
  context.beginPath();
  context.arc(SIZE * 0.43, SIZE * 0.46, 1.6, 0, Math.PI * 2);
  context.arc(SIZE * 0.57, SIZE * 0.46, 1.6, 0, Math.PI * 2);
  context.fill();
  return canvas;
}

/** 사진 한가운데를 정사각형으로 잘라 작은 캔버스에 옮깁니다(반씩 줄여 계단 없이). */
function squareThumb(image: HTMLImageElement): HTMLCanvasElement {
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  let source: CanvasImageSource = image;
  let sx = (image.naturalWidth - side) / 2;
  let sy = (image.naturalHeight - side) / 2;
  let size = side;
  // 한 번에 1/10 로 줄이면 브라우저가 픽셀을 듬성듬성 집어 가 거칠어집니다 — 절반씩 내려갑니다.
  while (size > PHOTO_SIZE * 2) {
    const next = Math.max(PHOTO_SIZE, Math.round(size / 2));
    const step = document.createElement("canvas");
    step.width = step.height = next;
    step.getContext("2d", { alpha: false })!.drawImage(source, sx, sy, size, size, 0, 0, next, next);
    source = step;
    sx = 0;
    sy = 0;
    size = next;
  }
  const thumb = document.createElement("canvas");
  thumb.width = thumb.height = PHOTO_SIZE;
  thumb
    .getContext("2d", { alpha: false, willReadFrequently: true })!
    .drawImage(source, sx, sy, size, size, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  return thumb;
}

export function useFilterSwatches(filters: FilterDef[], photo?: string | null) {
  const drawn = useMemo(() => {
    const result: Record<string, string> = {};
    for (const filter of filters) {
      const cached = cache.get(filter.key);
      if (cached !== undefined) {
        result[filter.key] = cached;
        continue;
      }
      let url = "";
      try {
        url = bakePreviewLook(drawFace(), filter, 0).toDataURL("image/jpeg", 0.85);
      } catch {
        // 썸네일을 못 만들면 이름만 보입니다 — 촬영 자체는 막지 않습니다.
      }
      cache.set(filter.key, url);
      result[filter.key] = url;
    }
    return result;
  }, [filters]);

  const [fromPhoto, setFromPhoto] = useState<{ photo: string; urls: Record<string, string> } | null>(null);
  useEffect(() => {
    if (!photo) {
      setFromPhoto(null);
      return;
    }
    let cancelled = false;
    void loadImage(photo)
      .then((image) => {
        if (cancelled) return;
        const thumb = squareThumb(image);
        const urls: Record<string, string> = {};
        for (const filter of filters) {
          try {
            const copy = document.createElement("canvas");
            copy.width = copy.height = PHOTO_SIZE;
            copy.getContext("2d", { alpha: false, willReadFrequently: true })!.drawImage(thumb, 0, 0);
            // 알갱이는 뺍니다 — 인화 해상도 기준 크기라 96px 그림에선 눈처럼 굵게 보입니다.
            urls[filter.key] = bakePreviewLook(copy, withoutGrain(filter), 0).toDataURL("image/jpeg", 0.85);
          } catch {
            // 이 칩만 그린 얼굴로 남습니다.
          }
        }
        setFromPhoto({ photo, urls });
      })
      .catch(() => {
        // 사진을 못 읽으면 그린 얼굴 그대로.
      });
    return () => {
      cancelled = true;
    };
  }, [photo, filters]);

  // 사진이 바뀐 직후에는 앞 사진의 썸네일을 쓰지 않습니다(다른 사람 얼굴이 잠깐 보이지 않게).
  return useMemo(
    () => (photo && fromPhoto?.photo === photo ? { ...drawn, ...fromPhoto.urls } : drawn),
    [drawn, fromPhoto, photo],
  );
}
