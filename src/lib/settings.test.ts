import { describe, expect, it } from "vitest";
import { DEFAULT_QUICK_FILTERS, DEFAULT_SETTINGS, normalizeSettings, visibleFilters } from "./settings";

describe("visibleFilters", () => {
  it("비우면 기본 여덟 — 원본·화사·따뜻한 날·여름·팝·노을·빈티지·흑백 순", () => {
    const names = visibleFilters({ ...DEFAULT_SETTINGS, enabledFilters: [] }).map((filter) => filter.name);
    expect(names).toEqual(["원본", "화사", "따뜻한 날", "여름", "팝", "노을", "빈티지", "흑백"]);
    expect(DEFAULT_QUICK_FILTERS).toEqual(["none", "glow", "warmDay", "summer", "pop", "golden", "vintage", "mono"]);
  });

  it("고른 것만, FILTERS 순서로", () => {
    const keys = visibleFilters({ ...DEFAULT_SETTINGS, enabledFilters: ["mono", "pop"] }).map(
      (filter) => filter.key,
    );
    expect(keys).toEqual(["pop", "mono"]);
  });
});

describe("normalizeSettings — 렌즈 위치", () => {
  it("기본값은 자동(기기를 보고 짐작)", () => {
    expect(normalizeSettings({}).lens).toBe("auto");
  });

  it("관리자가 고른 변은 그대로, 모르는 값은 자동으로", () => {
    expect(normalizeSettings({ lens: "bottom" }).lens).toBe("bottom");
    expect(normalizeSettings({ lens: "middle" }).lens).toBe("auto");
  });

  it("예전 저장본의 가로·세로별 값(camEdge·camEdges)은 읽지 않고 자동에서 다시 시작", () => {
    expect(normalizeSettings({ camEdge: "left" }).lens).toBe("auto");
    const next = normalizeSettings({ camEdges: { landscape: "top", portrait: "right" } });
    expect(next.lens).toBe("auto");
    expect("camEdges" in next).toBe(false);
  });
});
