import { useCallback, useEffect, useRef } from "react";
import type { Frame, Layout } from "../types";
import { frameTag } from "../config/frames";
import { PrintPreview } from "../components/Previews";
import { framePreviewKey } from "../hooks/usePrintPreviews";

type Props = {
  /** 꼬리표(행사·성탄 등)가 붙은 프레임이 앞에 오도록 정렬된 목록 */
  frames: Frame[];
  /** 앞 화면에서 고른 모양 — 미리보기를 이 모양으로 그립니다. */
  layout: Layout;
  previews: Record<string, string>;
  /** 카메라를 못 켠 이유. 프레임을 누르는 순간 카메라 권한을 묻기 때문에 여기서 보여줍니다. */
  error: string | null;
  /** 카메라를 켜는 중 — 카드를 연타해도 스트림을 두 번 열지 않게 잠급니다. */
  busy: boolean;
  onPick: (key: string) => void;
};

/**
 * 3 프레임 — 인화물을 책상에 늘어놓고 옆으로 넘기며 고릅니다. 누르면 바로 촬영 화면입니다.
 *
 * 아래 가는 줄은 **지금 몇 번째쯤을 보고 있고 얼마나 더 있는지**입니다. 넘기는 줄의 스크롤바를
 * 숨겨 둔 대신 두는 것이라, 프레임이 한 화면에 다 들어오면 나타나지 않습니다.
 */
export function FrameScreen({ frames, layout, previews, error, busy, onPick }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);

  // 넘길 때마다 다시 그리지 않도록(React 상태를 거치지 않고) 줄의 위치만 직접 옮깁니다.
  const sync = useCallback(() => {
    const scroller = scrollRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !track || !thumb) return;
    const total = scroller.scrollWidth;
    const visible = scroller.clientWidth;
    const overflows = total - visible > 1;
    track.hidden = !overflows;
    if (!overflows) return;
    thumb.style.width = `${(visible / total) * 100}%`;
    thumb.style.left = `${(scroller.scrollLeft / total) * 100}%`;
  }, []);

  useEffect(() => {
    sync();
    const scroller = scrollRef.current;
    if (!scroller) return;
    // 회전하거나 창 크기가 바뀌면 한 화면에 들어오는 장수가 달라집니다.
    const observer = new ResizeObserver(sync);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [sync, frames.length, layout.key]);

  return (
    <main className="frame-screen no-print">
      <h2 className="ask">
        어떤 프레임에 담을까요?
        <small>옆으로 넘기며 골라요</small>
      </h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div
        ref={scrollRef}
        className={`frame-scroll${layout.paper.w > layout.paper.h ? " wide" : ""}`}
        onScroll={sync}
      >
        {frames.map((item) => {
          const tag = frameTag(item);
          return (
            <button
              key={item.key}
              className={`frame-pick${tag ? " event" : ""}`}
              disabled={busy}
              onClick={() => onPick(item.key)}
            >
              <span className="frame-pick-thumb">
                <PrintPreview
                  layout={layout}
                  frame={item}
                  src={previews[framePreviewKey(item.key)]}
                  alt={`${item.name} 미리보기`}
                />
                {/* 꼬리표는 사진 귀퉁이에 붙인 스티커처럼 — 그림 상자 안에 두어야 그림 모서리에 맞춰집니다. */}
                {tag && <span className="event-badge">{tag}</span>}
              </span>
              <strong>{item.name}</strong>
              <small>{item.hint}</small>
            </button>
          );
        })}
      </div>
      <div ref={trackRef} className="frame-track" aria-hidden="true" hidden>
        <span ref={thumbRef} />
      </div>
    </main>
  );
}
