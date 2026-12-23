import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { FRAMES } from "./config/frames";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 오프라인에서도 열리도록 서비스 워커를 등록합니다(행사장 와이파이가 끊겨도 동작).
//
// **개발 중에는 등록하지 않습니다.** sw.js 는 문서 외 요청에 캐시 우선이라, dev 서버가 주는
// `/src/**.ts` 까지 캐시에 담아 버립니다. 그러면 소스를 고쳐도 브라우저는 옛 모듈을 계속 써서
// "고쳤는데 화면이 그대로"인 상태가 됩니다(실제로 여러 번 헤맸습니다 — 배포본은 Vite 가
// 파일명에 해시를 붙여 주므로 이 문제가 없고, 오직 dev 에서만 생깁니다).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const sw = navigator.serviceWorker;

  // 오프라인에서 필요한 파일을 서비스 워커가 미리 채우게 합니다(무엇을·왜는 sw.js 의 warm 참고).
  // 이 페이지가 이미 받은 파일들과 프레임 그림 주소를 함께 넘깁니다 — 서비스 워커가 자리
  // 잡기 전에 받은 것들은 캐시를 한 번도 안 거쳤기 때문입니다.
  const warm = () => {
    const loaded = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => url.startsWith(location.origin));
    const art = FRAMES.flatMap((frame) => [frame.logo, frame.badge])
      .filter((path): path is string => !!path)
      .map((path) => new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href);
    sw.controller?.postMessage({ type: "warm", urls: [...new Set([...loaded, ...art])] });
  };

  window.addEventListener("load", () => {
    sw.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
    // 첫 화면이 뜨는 걸 방해하지 않게 잠깐 뒤에 시작합니다. 이미 다 받아 둔 기기에서는
    // 서비스 워커가 "전부 있음" 만 확인하고 끝납니다.
    window.setTimeout(warm, 4000);
  });
  // 처음 설치됐거나 새 버전으로 바뀐 직후 — 새 캐시는 거의 비어 있으므로 다시 채웁니다.
  sw.addEventListener("controllerchange", () => window.setTimeout(warm, 1500));
} else if ("serviceWorker" in navigator) {
  // 이미 등록해 둔 기기(=예전에 dev 로 열어 본 브라우저)에서 옛 캐시를 계속 쓰지 않도록 걷어냅니다.
  void navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => Promise.all(registrations.map((r) => r.unregister())))
    .catch(() => undefined);
}
