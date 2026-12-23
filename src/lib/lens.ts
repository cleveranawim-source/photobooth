// 전면 카메라(렌즈)가 지금 화면의 어느 변 옆에 있는지 계산합니다 — 촬영 중 "여기를 봐요!" 가 붙을 자리.
//
// 웹에서는 렌즈 위치를 직접 알 수 없습니다. 대신 두 가지를 합칩니다.
//  1) 렌즈가 기기 몸체의 어느 변에 있는지(LensSide) — 기기를 바로 세운 방향(각도 0) 기준.
//     노트북·휴대폰·예전 iPad 는 위(짧은 변), 2022년 이후 iPad 는 오른쪽(긴 변)입니다.
//  2) 기기가 그 방향에서 얼마나 돌아가 있는지(Angle) — iOS 의 window.orientation.
// 예전에는 "가로일 때 오른쪽, 세로일 때 위" 처럼 화면 모양별로 변을 저장했는데, 가로는 두 가지(렌즈가
// 왼쪽·오른쪽)라 iPad 를 반대로 돌려 세우면 표시가 렌즈 반대편에 떴습니다. 각도를 읽으면 그 둘이 갈립니다.

import type { CamEdge, LensSetting, LensSide } from "../types";

/** 기기가 바로 선 방향에서 반시계로 돌아간 각도. window.orientation 과 같은 뜻이고 -90 은 270 으로 씁니다. */
export type Angle = 0 | 90 | 180 | 270;

/** 반시계로 90° 돌릴 때마다 기기의 한 변이 옮겨 가는 화면의 변: 위 → 왼쪽 → 아래 → 오른쪽 → 위. */
const RING: CamEdge[] = ["top", "left", "bottom", "right"];

/** 브라우저가 주는 각도(-90·90·180·270·360…)를 0·90·180·270 으로. 숫자가 아니면 0. */
export function normalizeAngle(raw: unknown): Angle {
  const value = typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
  return ((((Math.round(value / 90) * 90) % 360) + 360) % 360) as Angle;
}

/** 렌즈가 기기의 side 변에 있고 기기가 angle 만큼 돌아가 있을 때, 렌즈 옆에 오는 화면의 변. */
export function lensEdge(side: LensSide, angle: Angle): CamEdge {
  return RING[(RING.indexOf(side) + angle / 90) % 4];
}

/** 거꾸로 — 지금(angle) 화면의 edge 변 옆에 렌즈가 있다면, 렌즈는 기기의 어느 변에 있는가. 관리자가 누른 변을 저장할 때 씁니다. */
export function sideFromEdge(edge: CamEdge, angle: Angle): LensSide {
  return RING[(RING.indexOf(edge) - angle / 90 + 4) % 4];
}

/** 기기를 짐작하는 데 쓰는 값들. 테스트에서 바꿔 넣을 수 있게 따로 받습니다. */
export type DeviceHint = {
  userAgent: string;
  touchPoints: number;
  screenWidth: number;
  screenHeight: number;
};

// 렌즈가 긴 변에 있는 iPad 의 화면 크기(pt, 짧은 변×긴 변).
//  834×1210 · 1032×1376 — Pro 11"·13" (M4 이후). 이 크기는 긴 변 기종뿐입니다.
//  820×1180 — 10세대·A16·Air 11"(M2 이후). 짧은 변 기종인 Air 4·5세대도 같은 크기라 갈리지 않지만,
//             훨씬 많이 쓰이는 쪽으로 둡니다.
// 1024×1366 은 넣지 않습니다 — Pro 12.9"(짧은 변)와 Air 13"(긴 변)이 같은 크기인데, 이 앱을 처음 만든
// 키오스크가 Pro 12.9" 입니다. 짐작이 틀린 기기는 관리자 화면에서 렌즈 쪽을 한 번 누르면 됩니다.
const LONG_EDGE_IPADS = new Set(["834x1210", "1032x1376", "820x1180"]);

/** 기기를 보고 렌즈가 몸체의 어느 변에 있는지 짐작합니다. */
export function guessLensSide(device: DeviceHint): LensSide {
  // iPadOS 의 Safari 는 Mac 이라고 자기소개를 하므로 터치 여부로 가립니다.
  const isIPad =
    /iPad/.test(device.userAgent) || (/Macintosh/.test(device.userAgent) && device.touchPoints > 1);
  if (!isIPad) return "top";
  const short = Math.min(device.screenWidth, device.screenHeight);
  const long = Math.max(device.screenWidth, device.screenHeight);
  return LONG_EDGE_IPADS.has(`${short}x${long}`) ? "right" : "top";
}

const readDevice = (): DeviceHint => ({
  userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
  touchPoints: typeof navigator === "undefined" ? 0 : (navigator.maxTouchPoints ?? 0),
  screenWidth: typeof screen === "undefined" ? 0 : screen.width,
  screenHeight: typeof screen === "undefined" ? 0 : screen.height,
});

/** 관리자 설정값을 실제 변으로. "auto" 면 기기를 보고 짐작합니다. */
export function resolveLensSide(setting: LensSetting, device: DeviceHint = readDevice()): LensSide {
  return setting === "auto" ? guessLensSide(device) : setting;
}

/** 지금 기기가 돌아가 있는 각도. window.orientation(iOS·Android)이 없으면 screen.orientation, 그것도 없으면 0. */
export function readAngle(): Angle {
  if (typeof window === "undefined") return 0;
  const legacy = (window as { orientation?: unknown }).orientation;
  if (typeof legacy === "number") return normalizeAngle(legacy);
  return normalizeAngle(window.screen?.orientation?.angle);
}
