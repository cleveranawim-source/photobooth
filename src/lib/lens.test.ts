import { describe, expect, it } from "vitest";
import { guessLensSide, lensEdge, normalizeAngle, resolveLensSide, sideFromEdge } from "./lens";
import type { Angle } from "./lens";
import type { CamEdge } from "../types";

const ANGLES: Angle[] = [0, 90, 180, 270];
const SIDES: CamEdge[] = ["top", "right", "bottom", "left"];

describe("lensEdge — 기기를 돌리면 렌즈가 가는 화면의 변", () => {
  it("렌즈가 짧은 변에 있는 iPad: 바로 세우면 위, 반시계로 돌리면 왼쪽, 시계로 돌리면 오른쪽, 뒤집으면 아래", () => {
    expect(ANGLES.map((angle) => lensEdge("top", angle))).toEqual(["top", "left", "bottom", "right"]);
  });

  it("렌즈가 긴 변에 있는 iPad: 바로 세우면 오른쪽, 반시계로 돌려 가로로 세우면 위", () => {
    expect(ANGLES.map((angle) => lensEdge("right", angle))).toEqual(["right", "top", "left", "bottom"]);
  });

  it("관리자가 누른 화면의 변을 기기의 변으로 옮겼다가 되돌리면 같은 변", () => {
    for (const angle of ANGLES) {
      for (const edge of SIDES) {
        expect(lensEdge(sideFromEdge(edge, angle), angle)).toBe(edge);
      }
    }
  });

  it("시계로 돌려 세운 가로(-90)에서 화면 오른쪽을 누르면 기기의 위(짧은 변)", () => {
    expect(sideFromEdge("right", normalizeAngle(-90))).toBe("top");
  });
});

describe("normalizeAngle", () => {
  it("window.orientation 의 -90 은 270, 숫자가 아니면 0", () => {
    expect([0, 90, -90, 180, 270, 360].map(normalizeAngle)).toEqual([0, 90, 270, 180, 270, 0]);
    expect(normalizeAngle(undefined)).toBe(0);
    expect(normalizeAngle(Number.NaN)).toBe(0);
  });
});

describe("guessLensSide — 기기를 보고 짐작", () => {
  const ipad = (screenWidth: number, screenHeight: number) => ({
    // iPadOS 의 Safari 는 Mac 이라고 자기소개를 합니다.
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
    touchPoints: 5,
    screenWidth,
    screenHeight,
  });

  it("노트북(터치 없는 Mac)·휴대폰은 위", () => {
    expect(guessLensSide({ ...ipad(1512, 982), touchPoints: 0 })).toBe("top");
    expect(
      guessLensSide({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)", touchPoints: 5, screenWidth: 393, screenHeight: 852 }),
    ).toBe("top");
  });

  it("Pro 12.9형(1024×1366)·9세대(810×1080)·mini(744×1133)는 짧은 변 — 위", () => {
    expect(guessLensSide(ipad(1024, 1366))).toBe("top");
    expect(guessLensSide(ipad(810, 1080))).toBe("top");
    expect(guessLensSide(ipad(744, 1133))).toBe("top");
  });

  it("Pro M4 이후(834×1210·1032×1376)·10세대 계열(820×1180)은 긴 변 — 오른쪽. 가로·세로 값이 바뀌어 와도 같음", () => {
    expect(guessLensSide(ipad(1032, 1376))).toBe("right");
    expect(guessLensSide(ipad(1376, 1032))).toBe("right");
    expect(guessLensSide(ipad(834, 1210))).toBe("right");
    expect(guessLensSide(ipad(820, 1180))).toBe("right");
  });

  it("관리자가 직접 고른 값이 있으면 짐작하지 않음", () => {
    expect(resolveLensSide("left", ipad(1032, 1376))).toBe("left");
    expect(resolveLensSide("auto", ipad(1032, 1376))).toBe("right");
  });
});
