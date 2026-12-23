/**
 * 고르는 화면의 진행 표시 — 지금 어디이고 무엇이 남았는지를 **이름으로** 보여줍니다.
 * 점만 있을 때는 "셋 중 둘째"까지만 알 수 있었고, 다음에 뭘 하는지는 알 수 없었습니다.
 *
 * 하나뿐이라 건너뛴 단계는 목록에 없습니다(App 이 걸러서 넘깁니다 — 고르지도 않은 걸 "했다"고
 * 표시하지 않습니다). 남은 단계가 하나뿐이면 길잡이가 필요 없으므로 그리지 않습니다.
 * 클래스 이름(step-dots)은 그대로 둡니다 — 촬영 중 숨김 규칙과 검증 도구가 이 이름을 씁니다.
 */
export function StepDots({ steps, current }: { steps: string[]; current: number }) {
  // 상단 바는 3칸 격자라, 그리지 않을 때도 가운데 칸은 채워 둡니다.
  if (steps.length < 2) return <span />;
  return (
    <ol className="step-dots" aria-label={`${steps.length}단계 중 ${current}단계`}>
      {steps.map((name, index) => {
        const state = index + 1 === current ? "on" : index + 1 < current ? "done" : undefined;
        return (
          <li key={name} className={state} aria-current={state === "on" ? "step" : undefined}>
            <span className="step-num" aria-hidden="true">
              {index + 1}
            </span>
            <span className="step-name">{name}</span>
          </li>
        );
      })}
    </ol>
  );
}
