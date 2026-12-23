import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 화면 꺼짐 방지 — 행사 키오스크에서 iPad 자동 잠금이 걸리지 않게 합니다(iPadOS 16.4+).
 * 저전력 모드에서는 브라우저가 거부하므로, 운영 시 저전력 모드를 꺼두는 편이 좋습니다.
 */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let disposed = false;
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request("screen")) ?? null;
        if (disposed) lock?.release().catch(() => undefined);
      } catch (caught) {
        console.warn("화면 꺼짐 방지(Wake Lock)를 켤 수 없습니다:", caught);
      }
    };
    void request();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void request();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      lock?.release().catch(() => undefined);
    };
  }, []);
}

/** 보류가 아무리 오래 걸려 있어도 이 시간이 지나면 풉니다(공유 창이 안 닫힌 채 방치된 경우). */
const HOLD_LIMIT_MS = 5 * 60 * 1000;

type Hold = { since: number };

/**
 * 방치 시 자동 초기화 — 앞 팀의 사진이 다음 이용자에게 남아 있지 않게 합니다.
 * 화면을 만지면 타이머가 다시 시작됩니다.
 *
 * 마지막 warnBefore 초 동안은 남은 초를 돌려줍니다(그 전엔 null). 예고 없이 조용히
 * 초기화되면 사진 앞에서 얘기하던 손님이 "사라졌다"고 느낍니다 — 화면이 미리 알려주고,
 * 누르면 계속되게 합니다.
 *
 * `hold()` 는 **공유 시트·인쇄 창이 떠 있는 동안 초기화를 미루는** 손잡이입니다.
 * 그 창들은 브라우저 밖(시스템)이라, 그 안에서 프린터를 고르고 AirDrop 상대를 찾는 동안
 * 이 페이지에는 터치가 한 번도 안 들어옵니다. 그대로 방치로 치면 창을 띄워 둔 사이 완성 화면이
 * 시작 화면으로 바뀌어, 돌아와 보니 사진이 사라져 있습니다(예고 문구도 창에 가려 안 보입니다).
 * `hold()` 가 돌려준 함수를 부르면 보류가 풀리고 그때부터 처음부터 다시 셉니다.
 * 인쇄 창은 브라우저가 알려 주는 beforeprint·afterprint 로 여기서 직접 보류합니다.
 */
export function useIdleReset(active: boolean, seconds: number, onIdle: () => void, warnBefore = 20) {
  const callbackRef = useRef(onIdle);
  callbackRef.current = onIdle;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  // 걸려 있는 보류들. 비어 있지 않으면 시간이 다 돼도 초기화하지 않습니다.
  const holdsRef = useRef(new Set<Hold>());
  const armRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!active) {
      setSecondsLeft(null);
      return;
    }
    const holds = holdsRef.current;
    let deadline = Date.now() + seconds * 1000;
    let timer = 0;
    const arm = () => {
      deadline = Date.now() + seconds * 1000;
      window.clearTimeout(timer);
      setSecondsLeft(null);
      timer = window.setTimeout(tick, 1000);
    };
    const tick = () => {
      const now = Date.now();
      holds.forEach((hold) => {
        if (now - hold.since >= HOLD_LIMIT_MS) holds.delete(hold);
      });
      // 창이 떠 있는 동안은 세지 않습니다 — 닫히면 처음부터 다시 셉니다.
      if (holds.size) {
        arm();
        return;
      }
      const left = Math.ceil((deadline - now) / 1000);
      if (left <= 0) {
        setSecondsLeft(null);
        callbackRef.current();
        return;
      }
      setSecondsLeft(left <= warnBefore ? left : null);
      timer = window.setTimeout(tick, 1000);
    };
    // 페이지가 터치를 받았다는 건 그 위를 덮고 있던 공유 시트·인쇄 창이 이미 닫혔다는 뜻입니다.
    // 창이 닫혔는데도 브라우저가 알려 주지 않아 남은 보류를 여기서 걷어냅니다.
    const onActivity = () => {
      holds.clear();
      arm();
    };
    let printHold: Hold | null = null;
    const onBeforePrint = () => {
      if (printHold) holds.delete(printHold);
      printHold = { since: Date.now() };
      holds.add(printHold);
    };
    const onAfterPrint = () => {
      if (printHold) holds.delete(printHold);
      printHold = null;
      arm();
    };
    armRef.current = arm;
    arm();
    const events: (keyof WindowEventMap)[] = ["pointerdown", "keydown"];
    events.forEach((event) => window.addEventListener(event, onActivity));
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.clearTimeout(timer);
      armRef.current = () => undefined;
      holds.clear();
      events.forEach((event) => window.removeEventListener(event, onActivity));
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [active, seconds, warnBefore]);

  const hold = useCallback(() => {
    const entry: Hold = { since: Date.now() };
    holdsRef.current.add(entry);
    return () => {
      if (holdsRef.current.delete(entry)) armRef.current();
    };
  }, []);

  return { secondsLeft, hold };
}
