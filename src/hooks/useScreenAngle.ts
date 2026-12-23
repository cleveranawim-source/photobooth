import { useEffect, useState } from "react";
import { readAngle, type Angle } from "../lib/lens";

/**
 * 기기가 바로 선 방향에서 돌아가 있는 각도(0·90·180·270). 렌즈가 지금 화면의 어느 변 옆에 있는지
 * 계산하는 데 씁니다(lib/lens) — 화면이 가로인지 세로인지만 봐서는 반대로 돌려 세운 것을 가릴 수 없습니다.
 */
export function useScreenAngle(): Angle {
  const [angle, setAngle] = useState<Angle>(readAngle);
  useEffect(() => {
    const update = () => setAngle(readAngle());
    update();
    // iOS 는 orientationchange, 그 밖은 screen.orientation 의 change. resize 는 둘 다 안 오는 브라우저 대비.
    window.addEventListener("orientationchange", update);
    window.addEventListener("resize", update);
    const orientation = window.screen?.orientation;
    orientation?.addEventListener?.("change", update);
    return () => {
      window.removeEventListener("orientationchange", update);
      window.removeEventListener("resize", update);
      orientation?.removeEventListener?.("change", update);
    };
  }, []);
  return angle;
}
