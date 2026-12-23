import { useEffect, useMemo, useRef, useState } from "react";
import type { CamEdge, LensSetting, Settings } from "../types";
import { FRAMES } from "../config/frames";
import { FILTERS } from "../config/filters";
import { LAYOUTS, findLayout, shotsNeeded } from "../config/layouts";
import { DEFAULT_SETTINGS, normalizeSettings } from "../lib/settings";
import { Icon } from "../components/Icon";
import { FrameSwatch } from "../components/Previews";
import { useIdleReset } from "../hooks/useKiosk";
import { useScreenAngle } from "../hooks/useScreenAngle";
import { lensEdge, resolveLensSide, sideFromEdge } from "../lib/lens";

type Props = {
  settings: Settings;
  onSave: (settings: Settings) => void;
  onClose: () => void;
  /** 카메라 없이 샘플 인화물로 완성 화면을 열어 봅니다(운영자 확인용). */
  onSample: () => void;
};

// 렌즈 쪽을 고르는 단추 넷 — 화면에는 기기 그림 둘레에 실제 방향대로 놓입니다(styles.css 의 .lens-pick).
const LENS_EDGES: { key: CamEdge; label: string }[] = [
  { key: "top", label: "위" },
  { key: "left", label: "왼쪽" },
  { key: "right", label: "오른쪽" },
  { key: "bottom", label: "아래" },
];

export function AdminScreen({ settings, onSave, onClose, onSample }: Props) {
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState(false);
  const [draft, setDraft] = useState<Settings>(settings);
  const [saved, setSaved] = useState(false);
  // 렌즈가 지금 화면의 어느 변 옆에 있는지 — 촬영 화면과 같은 계산이라 여기서 본 자리에 그대로 뜹니다.
  const angle = useScreenAngle();
  const lensNow = lensEdge(resolveLensSide(draft.lens), angle);
  // 렌즈 위치 칸이 화면에 보이는 동안만 실제 자리에 표시를 띄워 보입니다(다른 칸을 가리지 않게).
  const lensRef = useRef<HTMLElement>(null);
  const [lensInView, setLensInView] = useState(false);
  // "기본값으로 되돌리기"는 저장 버튼 바로 옆이라 한 번 더 묻습니다.
  const [confirmReset, setConfirmReset] = useState(false);

  // PIN 화면을 열어 둔 채 자리를 뜨면 키오스크가 거기서 멈춥니다 — 손님이 제목을 길게 눌러
  // 우연히 들어올 수도 있어서, 방치되면 환영 화면으로 돌려보냅니다. 잠금을 푼 뒤에는
  // 설정을 고치는 중일 수 있으니 걸지 않습니다.
  useIdleReset(!unlocked, settings.idleSeconds, onClose);

  const patch = (changes: Partial<Settings>) => {
    setDraft((previous) => ({ ...previous, ...changes }));
    setSaved(false);
  };

  // 렌즈 위치만은 누르는 즉시 저장합니다 — 화면 끝의 표시가 바로 옮겨 가는데 맨 아래 「저장」을 따로 눌러야
  // 한다면 "옮겼는데 촬영 때는 그대로" 가 되기 쉽습니다. 다른 칸에 적던 값은 건드리지 않습니다.
  const setLens = (lens: LensSetting) => {
    setDraft((previous) => ({ ...previous, lens }));
    onSave({ ...settings, lens });
  };

  useEffect(() => {
    const node = lensRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setLensInView(entry.isIntersecting), {
      threshold: 0.4,
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [unlocked]);

  const toggleIn = (list: string[], key: string) =>
    list.includes(key) ? list.filter((item) => item !== key) : [...list, key];

  // 켜 둔 레이아웃 중 가장 많은 사진이 필요한 값 — 촬영 컷 수가 이보다 적으면 안 됩니다.
  const minShots = useMemo(() => {
    const enabled = draft.enabledLayouts.length
      ? draft.enabledLayouts
      : LAYOUTS.map((layout) => layout.key);
    return Math.max(...enabled.map((key) => shotsNeeded(findLayout(key))));
  }, [draft.enabledLayouts]);

  if (!unlocked) {
    return (
      <main className="admin-gate no-print">
        <Icon name="lock" />
        <h2>관리자 모드</h2>
        <p>PIN 네 자리를 입력하세요.</p>
        <input
          className="text-field pin"
          type="password"
          inputMode="numeric"
          autoFocus
          maxLength={4}
          value={pinInput}
          onChange={(event) => {
            const value = event.target.value.replace(/\D/g, "");
            setPinInput(value);
            setPinError(false);
            if (value.length === 4) {
              if (value === settings.pin) setUnlocked(true);
              else {
                setPinError(true);
                setPinInput("");
              }
            }
          }}
        />
        {pinError && <p className="admin-error">PIN이 맞지 않습니다.</p>}
        <button className="ghost-button" onClick={onClose}>
          돌아가기
        </button>
      </main>
    );
  }

  return (
    <main className="admin no-print">
      <header className="screen-head admin-head">
        <div>
          <h2>관리자 모드</h2>
          <p>바꾼 값은 이 기기에만 저장됩니다.</p>
        </div>
        <button className="ghost-button" onClick={onClose}>
          닫기
        </button>
      </header>

      <section className="admin-group">
        <h3>인화물에 찍히는 문구</h3>
        <label>
          이름
          <input
            className="text-field"
            value={draft.title}
            maxLength={24}
            onChange={(event) => patch({ title: event.target.value })}
          />
        </label>
        <label>
          영문 문구 (이름 아래 작은 글씨)
          <input
            className="text-field"
            value={draft.tagline}
            maxLength={32}
            onChange={(event) => patch({ tagline: event.target.value })}
          />
        </label>
        <label>
          기본 문구 (손님이 바꿀 수 있음)
          <input
            className="text-field"
            value={draft.caption}
            maxLength={20}
            onChange={(event) => patch({ caption: event.target.value })}
          />
        </label>
      </section>

      <section className="admin-group">
        <h3>촬영·인쇄</h3>
        <div className="admin-row">
          <label>
            인쇄 매수
            <input
              className="text-field short"
              type="number"
              inputMode="numeric"
              min={1}
              max={10}
              value={draft.copies}
              onChange={(event) => patch({ copies: Number(event.target.value) })}
            />
          </label>
          <label>
            촬영 컷 수 (최소 {minShots})
            <input
              className="text-field short"
              type="number"
              inputMode="numeric"
              min={minShots}
              max={8}
              value={draft.shootCount}
              onChange={(event) => patch({ shootCount: Number(event.target.value) })}
            />
          </label>
          <label>
            카운트다운 (초)
            <input
              className="text-field short"
              type="number"
              inputMode="numeric"
              min={3}
              max={10}
              value={draft.countdown}
              onChange={(event) => patch({ countdown: Number(event.target.value) })}
            />
          </label>
          <label>
            자동 초기화 (초)
            <input
              className="text-field short"
              type="number"
              inputMode="numeric"
              min={20}
              max={600}
              value={draft.idleSeconds}
              onChange={(event) => patch({ idleSeconds: Number(event.target.value) })}
            />
          </label>
          <label>
            피부 보정 (0~100)
            <input
              className="text-field short"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={5}
              value={draft.skinSmooth}
              onChange={(event) => patch({ skinSmooth: Number(event.target.value) })}
            />
          </label>
        </div>
        <p className="admin-note">
          촬영 컷 수를 칸 수와 같게 두면 &lsquo;바꾸기&rsquo; 화면이 사라지고 바로 완성으로 가요.
        </p>
        <p className="admin-note">
          피부 보정은 결과물에만 들어갑니다 — 촬영 화면에서는 보이지 않아요. 볼·이마의 결만
          정리하고 눈매와 머리카락은 그대로 둡니다. 0 이면 끕니다. 너무 올리면 인화했을 때
          얼굴이 밋밋해 보이니 40 안팎을 권합니다.
        </p>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={draft.timelapse}
            onChange={(event) => patch({ timelapse: event.target.checked })}
          />
          촬영 과정 타임랩스 영상 만들기
        </label>
      </section>

      <section className="admin-group lens-group" ref={lensRef}>
        <h3>카메라 렌즈 위치</h3>
        <p className="admin-note">
          촬영 중 &lsquo;여기를 봐요!&rsquo;가 렌즈 옆 화면 끝에 떠서 아이들 시선이 렌즈로 향해요. 지금 화면 끝에 떠
          있는 표시가 렌즈 옆에 있으면 그대로 두세요. 다른 곳에 있으면 렌즈가 있는 쪽을 눌러 주세요. 누르면 바로
          저장돼요.
        </p>
        <div className={`lens-pick at-${lensNow}`}>
          {LENS_EDGES.map((edge) => (
            <button
              key={edge.key}
              className={`pill side-${edge.key}${lensNow === edge.key ? " selected" : ""}`}
              aria-pressed={lensNow === edge.key}
              onClick={() => setLens(sideFromEdge(edge.key, angle))}
            >
              {edge.label}
            </button>
          ))}
          {/* 지금 세워 둔 모양의 기기 그림 — 둘레의 점이 렌즈 자리 */}
          <div className="lens-device" aria-hidden="true">
            <span />
          </div>
        </div>
        <p className="admin-note">
          한 번 맞춰 두면 iPad 를 돌리거나 반대로 세워도 표시가 렌즈를 따라가요.{" "}
          {draft.lens === "auto" ? "지금은 기기를 보고 자동으로 맞춘 자리예요." : "지금은 직접 맞춘 자리예요."}
        </p>
        {draft.lens !== "auto" && (
          <button className="ghost-button lens-auto" onClick={() => setLens("auto")}>
            자동으로 되돌리기
          </button>
        )}
        {lensInView && (
          <div className={`lens-preview edge-${lensNow}`} aria-hidden="true">
            <div className="look-here">
              <Icon name="camera" /> 여기를 봐요!
            </div>
          </div>
        )}
        <p className="admin-note">
          가로로 세우면 더 넓게 찍혀 단체 촬영에 좋고, 세로는 폭이 좁아 한두 명에 맞아요(카메라 프레임이
          방향을 따라 돌기 때문). 2×2 격자·가로 띠처럼 세로로 긴 칸은 세로로 세웠을 때 화질이 더 좋습니다.
        </p>
      </section>

      <section className="admin-group">
        <h3>손님에게 보여줄 레이아웃</h3>
        <p className="admin-note">아무것도 고르지 않으면 전부 보여줍니다.</p>
        <div className="chip-list tight">
          {LAYOUTS.map((layout) => (
            <button
              key={layout.key}
              className={`pill${draft.enabledLayouts.includes(layout.key) ? " selected" : ""}`}
              onClick={() => patch({ enabledLayouts: toggleIn(draft.enabledLayouts, layout.key) })}
            >
              {layout.name}
            </button>
          ))}
        </div>
        <label>
          기본 레이아웃
          <select
            className="text-field"
            value={draft.defaultLayout}
            onChange={(event) => patch({ defaultLayout: event.target.value })}
          >
            {LAYOUTS.map((layout) => (
              <option key={layout.key} value={layout.key}>
                {layout.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="admin-group">
        <h3>손님에게 보여줄 프레임</h3>
        <p className="admin-note">
          아무것도 고르지 않으면 전부 보여줍니다. 행사·철 프레임(우리 반·성탄·행사 꼬리표)은 손님 화면 맨 앞에
          옵니다. 철이 지난 프레임은 여기서 빼 두세요 — 하나라도 고르면 고른 것만 보입니다.
        </p>
        <div className="chip-list">
          {FRAMES.map((frame) => (
            <button
              key={frame.key}
              className={`frame-chip${draft.enabledFrames.includes(frame.key) ? " selected" : ""}`}
              onClick={() => patch({ enabledFrames: toggleIn(draft.enabledFrames, frame.key) })}
            >
              <FrameSwatch frame={frame} />
              <span>
                <strong>{frame.name}</strong>
              </span>
            </button>
          ))}
        </div>
        <label>
          기본 프레임
          <select
            className="text-field"
            value={draft.defaultFrame}
            onChange={(event) => patch({ defaultFrame: event.target.value })}
          >
            {FRAMES.map((frame) => (
              <option key={frame.key} value={frame.key}>
                {frame.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="admin-group">
        <h3>손님에게 보여줄 필터</h3>
        <p className="admin-note">
          아무것도 고르지 않으면 원본·화사·따뜻한 날·여름·팝·노을·빈티지·흑백 여덟을 보여줍니다. 촬영 전에
          고르고, 완성 화면에서도 바꿀 수 있어요. 많이 켤수록 촬영 화면이 복잡해져요.
        </p>
        <div className="chip-list tight">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              className={`pill${draft.enabledFilters.includes(item.key) ? " selected" : ""}`}
              onClick={() => patch({ enabledFilters: toggleIn(draft.enabledFilters, item.key) })}
            >
              {item.name}
            </button>
          ))}
        </div>
      </section>

      <section className="admin-group">
        <h3>관리자 PIN</h3>
        <input
          className="text-field short"
          inputMode="numeric"
          maxLength={4}
          value={draft.pin}
          onChange={(event) => patch({ pin: event.target.value.replace(/\D/g, "") })}
        />
        {!/^\d{4}$/.test(draft.pin) && <p className="admin-error">숫자 네 자리로 입력하세요.</p>}
      </section>

      <div className="admin-actions">
        {confirmReset ? (
          <span className="confirm-row" role="group" aria-label="기본값으로 되돌리기 확인">
            <span>입력한 값을 모두 기본값으로 바꿀까요?</span>
            <button
              className="ghost-button danger"
              onClick={() => {
                setDraft(DEFAULT_SETTINGS);
                setSaved(false);
                setConfirmReset(false);
              }}
            >
              되돌리기
            </button>
            <button className="ghost-button" onClick={() => setConfirmReset(false)}>
              취소
            </button>
          </span>
        ) : (
          <button className="ghost-button" onClick={() => setConfirmReset(true)}>
            기본값으로 되돌리기
          </button>
        )}
        <button className="ghost-button" onClick={onSample}>
          샘플 인화물 보기
        </button>
        <button className="ghost-button" onClick={onClose}>
          닫기
        </button>
        <button
          className="primary-button"
          disabled={!/^\d{4}$/.test(draft.pin)}
          onClick={() => {
            // 비워 둔 숫자 칸(0)·범위를 벗어난 값은 저장본을 읽을 때와 같은 규칙으로 다듬습니다.
            // 다듬은 값을 칸에도 되돌려 보여 줘, 화면에 보이는 값과 실제로 쓰이는 값이 어긋나지 않게 합니다.
            const clean = normalizeSettings({
              ...draft,
              shootCount: Math.max(draft.shootCount, minShots),
            } as unknown as Record<string, unknown>);
            setDraft(clean);
            onSave(clean);
            setSaved(true);
          }}
        >
          <Icon name="check" /> {saved ? "저장했어요" : "저장"}
        </button>
      </div>
    </main>
  );
}
