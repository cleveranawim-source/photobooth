import type { FilterDef } from "../types";
import { drawCover, loadImage, sleep } from "./canvas";
import { bakePreviewLook, supportsCanvasFilter, withoutGrain } from "./filterEngine";

// 촬영하는 동안 일정 간격으로 스냅샷을 모아 두었다가, 끝나면 빠르게 이어붙여
// 짧은 타임랩스 영상으로 만듭니다. 재미용 보너스라 540p·짧은 길이로 가볍게 갑니다
// (생성도 공유 시트 준비도 빨라집니다).
const TIMELAPSE = {
  intervalMs: 450,
  maxFrames: 50,
  playbackFps: 20,
  width: 960,
  height: 540,
};

export type Clip = { url: string; blob: Blob; ext: string };

/**
 * 촬영 시작 시 호출 — 반환된 stop() 이 모아둔 프레임 목록을 돌려줍니다.
 * 스냅샷은 **필터를 입히지 않은 원본**으로 모읍니다. 필터는 영상을 만들 때(buildTimelapse) 입혀서,
 * 완성 화면에서 필터를 바꾸면 같은 스냅샷으로 영상도 다시 만들 수 있습니다.
 */
export function startTimelapseCapture(getVideo: () => HTMLVideoElement | null) {
  const snapCanvas = document.createElement("canvas");
  snapCanvas.width = TIMELAPSE.width;
  snapCanvas.height = TIMELAPSE.height;
  const snapContext = snapCanvas.getContext("2d", { alpha: false });
  const frames: string[] = [];
  let active = true;
  let last = -Infinity;

  const tick = (now: number) => {
    if (!active) return;
    requestAnimationFrame(tick);
    if (now - last < TIMELAPSE.intervalMs) return;
    const source = getVideo();
    if (snapContext && source && source.videoWidth && frames.length < TIMELAPSE.maxFrames) {
      last = now;
      snapContext.save();
      snapContext.translate(TIMELAPSE.width, 0);
      snapContext.scale(-1, 1); // 미리보기와 같은 좌우 반전
      drawCover(
        snapContext,
        source,
        source.videoWidth,
        source.videoHeight,
        0,
        0,
        TIMELAPSE.width,
        TIMELAPSE.height,
      );
      snapContext.restore();
      frames.push(snapCanvas.toDataURL("image/jpeg", 0.8));
    }
  };
  requestAnimationFrame(tick);

  return {
    stop: () => {
      active = false;
      return frames;
    },
  };
}

/** 이 필터가 화면 색을 실제로 바꾸는지("원본"이면 false). */
const changesLook = (filter: FilterDef) =>
  (filter.previewCss ?? filter.css) !== "none" || !!filter.bloom || !!filter.film;

/**
 * 모은 스냅샷들을 playbackFps 로 재생하며 녹화 → 짧은 영상 파일을 만듭니다.
 *
 * `filter` 를 넘기면 **사진과 같은 필터가 영상에도 입혀집니다** — 인화에 쓰는 것과 같은 엔진
 * (bakePreviewLook)이라 흑백으로 찍으면 영상도 흑백, 노을이면 영상도 노을빛입니다. 필름 알갱이만
 * 뺍니다(움직이는 화면에선 먼지처럼 보이고 540p 압축에서 뭉개집니다). 화각은 그대로 전체 장면입니다
 * (메이킹 영상이라 사진 칸 밖까지 보이는 편이 자연스럽습니다).
 *
 * `cancelled` 가 true 를 돌려주면 만들던 것을 버리고 null 로 끝냅니다 — 완성 화면에서 필터를
 * 연달아 바꿀 때 앞의 영상을 끝까지 만들지 않게.
 */
export async function buildTimelapse(
  frameUrls: string[],
  filter?: FilterDef,
  cancelled: () => boolean = () => false,
): Promise<Clip | null> {
  if (frameUrls.length < 2 || typeof MediaRecorder === "undefined") return null;
  try {
    const images = await Promise.all(frameUrls.map(loadImage));
    if (cancelled()) return null;
    const { width, height } = TIMELAPSE;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;

    // 필터는 녹화 캔버스가 아니라 따로 둔 작업 캔버스에서 입힙니다 — 덜 구워진 화면이 녹화에
    // 섞이지 않게. 다 구워진 그림만 녹화 캔버스로 옮깁니다.
    const look = filter && changesLook(filter) ? withoutGrain(filter) : null;
    const stage = look ? document.createElement("canvas") : null;
    if (stage) {
      stage.width = width;
      stage.height = height;
    }
    // 픽셀을 직접 읽는 경로(iPad)에서는 CPU 쪽에 두라고 알려 줍니다(GPU 리드백 방지).
    const stageContext = stage?.getContext("2d", { alpha: false, willReadFrequently: !supportsCanvasFilter });
    const dress = (image: HTMLImageElement): CanvasImageSource => {
      if (!look || !stage || !stageContext) return image;
      stageContext.drawImage(image, 0, 0, width, height);
      return bakePreviewLook(stage, look, 0);
    };

    const recStream = canvas.captureStream(TIMELAPSE.playbackFps);
    // iPad 는 mp4(avc1), 그 외는 webm 을 잡습니다.
    const candidates = [
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    const isSupported = (type: string) =>
      typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(type);
    const mime = candidates.find(isSupported) || "";
    const recorder = mime
      ? new MediaRecorder(recStream, { mimeType: mime, videoBitsPerSecond: 2_500_000 })
      : new MediaRecorder(recStream);
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size) chunks.push(event.data);
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    let next = dress(images[0]);
    context.drawImage(next, 0, 0, width, height);
    recorder.start();
    const frameMs = 1000 / TIMELAPSE.playbackFps;
    for (let index = 0; index < images.length && !cancelled(); index += 1) {
      const started = performance.now();
      context.drawImage(next, 0, 0, width, height);
      // 이 장면이 화면에 머무는 동안 다음 장면을 미리 굽습니다 — 굽는 시간만큼 재생이 늘어지지 않게.
      if (index + 1 < images.length) next = dress(images[index + 1]);
      await sleep(Math.max(0, frameMs - (performance.now() - started)));
    }
    if (!cancelled()) await sleep(300); // 마지막 프레임 잠깐 유지
    recorder.stop();
    await stopped;
    recStream.getTracks().forEach((track) => track.stop());
    if (cancelled()) return null;
    const type = mime || "video/webm";
    const blob = new Blob(chunks, { type });
    return blob.size
      ? { url: URL.createObjectURL(blob), blob, ext: type.includes("mp4") ? "mp4" : "webm" }
      : null;
  } catch {
    return null;
  }
}
