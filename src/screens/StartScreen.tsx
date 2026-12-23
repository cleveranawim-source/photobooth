import { useRef } from "react";
import { Icon } from "../components/Icon";

type Props = {
  title: string;
  tagline: string;
  /**
   * "이런 게 나와요" — 실제 합성기로 만든 샘플 인화물(최대 3장). 눌러도 버튼과 똑같이 시작합니다.
   * 자리마다 한 칸이고, 아직 못 만든 칸은 null 입니다 — 먼저 만들어진 그림이 남의 자리에 놓였다가
   * 옮겨 가지 않도록 자리를 고정해 둡니다.
   */
  samples: (string | null)[];
  /** 샘플이 가로로 긴 인화물인지(가로 4컷 띠) — 펼쳐 놓는 모양이 달라집니다. */
  wide: boolean;
  /** 모양·프레임이 하나뿐이면 이 버튼이 곧 카메라라, 카메라 오류가 여기 보입니다. */
  error: string | null;
  /** 카메라를 켜는 중 — 연타해도 스트림을 두 번 열지 않게 버튼을 잠급니다. */
  busy: boolean;
  onStart: () => void;
  onAdmin: () => void;
};

/**
 * 첫 화면. 고르는 건 아무것도 없고 버튼 하나뿐입니다.
 * 주인공은 인화물입니다 — 책상 위에 방금 뽑은 사진 석 장을 펼쳐 놓은 모습으로 크게 보여 주고,
 * 글과 버튼은 그 옆에 조용히 둡니다(세로로 세우면 사진이 위, 글과 버튼이 아래).
 */
export function StartScreen({ title, tagline, samples, wide, error, busy, onStart, onAdmin }: Props) {
  // 관리자 화면은 제목을 2초 길게 눌러 엽니다 — 손님 눈에 띄지 않게.
  const pressTimer = useRef(0);
  const holdStart = () => {
    window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(onAdmin, 2000);
  };
  const holdEnd = () => window.clearTimeout(pressTimer.current);

  return (
    <main className={`start no-print${samples.length ? "" : " start--bare"}`}>
      <div className="start-copy">
        <h1
          className="brand"
          onPointerDown={holdStart}
          onPointerUp={holdEnd}
          onPointerLeave={holdEnd}
          onContextMenu={(event) => event.preventDefault()}
        >
          {/* 이름을 비워 두면 길게 누를 자리가 사라져 관리자 화면에 못 들어갑니다 — 그때는 앱 이름을 둡니다. */}
          {title.trim() || "4컷 사진"}
        </h1>
        {tagline.trim() && <p className="brand-tagline">{tagline}</p>}

        <button className="primary-button start-button" onClick={onStart} disabled={busy}>
          <Icon name="camera" />
          {busy ? "카메라 켜는 중…" : "사진 찍기"}
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>

      {samples.length > 0 && (
        // 사진을 누르는 손님이 많습니다 — 버튼과 같은 일을 합니다. 읽어 주는 기기에는 버튼 하나만 알립니다.
        <div
          className={`start-samples${wide ? " wide" : ""}`}
          data-count={samples.length}
          aria-hidden="true"
          onClick={busy ? undefined : onStart}
        >
          {samples.map(
            (src, index) => src && <img key={index} className={`sample-${index}`} src={src} alt="" draggable={false} />,
          )}
        </div>
      )}
    </main>
  );
}
