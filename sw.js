// 행사장 와이파이가 끊겨도 앱이 열리고 인화까지 되도록 하는 오프라인 캐시입니다.
//
// 아이콘·fonts/korean.css 처럼 **이름이 그대로인 파일을 바꿨다면 반드시 버전을 올립니다.**
// 캐시 우선 전략이라 안 올리면 이미 설치된 기기가 옛 파일을 계속 씁니다.
const CACHE = "photobooth-v6";
// 문서 요청에서 네트워크를 기다려 주는 상한. 넘기면 저장해 둔 화면으로 먼저 엽니다.
const NAVIGATE_TIMEOUT_MS = 3000;

// 이름이 고정된 파일. 설치할 때 한꺼번에 받습니다.
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./fonts/korean.css",
];

// 내용이 바뀌면 이름도 바뀌는 파일(폰트 조각·프레임 그림). 캐시 버전이 올라가도 다시 받지
// 않고 옛 캐시에서 그대로 옮겨 옵니다 — 폰트만 4MB 라 매번 새로 받으면 낭비입니다.
// (폰트를 같은 이름으로 다시 만들었다면 이 규칙에서 빼거나 폴더 이름을 바꿔야 합니다.)
const KEEP_ACROSS_VERSIONS = /\/(fonts\/[^/]+\.woff2|frames\/[^/]+)$/;

// 캐시에서 찾을 때는 응답의 Vary 헤더를 따지지 않습니다.
//
// 번들(<script crossorigin>)과 폰트는 브라우저가 Origin 헤더를 붙여 요청하는데, 우리는 주소만으로
// 받아 담습니다(Origin 없음). 서버가 `Vary: Origin` 을 보내면 둘이 "다른 요청"으로 취급돼 캐시에
// 파일이 다 있어도 못 찾고, 오프라인에서 빈 화면이 됩니다(로컬 미리보기 서버로 실측).
// GitHub Pages 는 `Vary: Accept-Encoding` 뿐이라 걸리지 않지만, 호스팅을 옮겨도 깨지지 않게 합니다 —
// 전부 같은 출처의 정적 파일이라 헤더에 따라 내용이 달라질 일이 없습니다.
const ANY_VARY = { ignoreVary: true };

const scopeUrl = (path) => new URL(path, self.registration.scope).href;
const isOurs = (url) => new URL(url, self.location.href).origin === self.location.origin;

/** 저장해 둔 index.html 이 가리키는 번들(JS·CSS) 주소들. 배포마다 이름이 바뀝니다. */
async function bundleUrls(cache) {
  const page = await cache.match(scopeUrl("./index.html"), ANY_VARY);
  if (!page) return [];
  const html = await page.text();
  const urls = new Set();
  for (const [, link] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(link, self.registration.scope);
    if (url.origin === self.location.origin && url.pathname.includes("/assets/")) urls.add(url.href);
  }
  return [...urls];
}

/** fonts/korean.css 에 적힌 폰트 조각 전부. */
async function fontUrls(cache) {
  const cssUrl = scopeUrl("./fonts/korean.css");
  const sheet = await cache.match(cssUrl, ANY_VARY);
  if (!sheet) return [];
  const css = await sheet.text();
  const urls = new Set();
  for (const [, link] of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    const url = new URL(link, cssUrl);
    if (url.origin === self.location.origin && url.pathname.endsWith(".woff2")) urls.add(url.href);
  }
  return [...urls];
}

/** 아직 캐시에 없는 것만 받아 담습니다. 실패(오프라인 등)는 조용히 넘기고 다음 기회에 다시 합니다. */
async function addMissing(cache, urls, lanes = 4) {
  const queue = [...new Set(urls)];
  const lane = async () => {
    while (queue.length) {
      const url = queue.shift();
      try {
        if (await cache.match(url, ANY_VARY)) continue;
        const response = await fetch(url);
        // 404 같은 실패 응답을 담으면 배포를 고쳐도 계속 깨진 파일이 나옵니다 — 성공만 담습니다.
        if (response.ok && response.type === "basic") await cache.put(url, response);
      } catch {
        // 네트워크가 없으면 여기로 옵니다. 다음에 앱을 열 때 이어서 받습니다.
      }
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
}

/**
 * 오프라인에서 필요한 것을 미리 채웁니다. 페이지가 "warm" 메시지로 부릅니다.
 *
 * 왜 필요한가: 처음 연 페이지는 서비스 워커가 자리 잡기 **전에** JS·CSS·폰트를 받아 버려서,
 * 그 요청들은 아래 fetch 핸들러를 한 번도 안 거칩니다. 예전에는 그래서 캐시에 껍데기 7개만
 * 있고 정작 앱 번들이 없었습니다(배포본으로 실측: assets/*.js·css, 폰트 53개 모두 없음) —
 * 한 번 열어 본 뒤 와이파이가 끊기면 다음 실행에서 빈 화면이 됩니다.
 *
 * 폰트는 unicode-range 조각이라 "지금까지 화면에 나온 글자"의 조각만 받아져 있습니다.
 * 손님이 처음 보는 글자(이름 등)를 문구에 적으면 새 조각이 필요한데, 오프라인이면 못 받고
 * 캔버스는 조용히 기본 글꼴로 인화합니다. 그래서 조각 전부(4MB)를 뒤에서 미리 받아 둡니다.
 */
async function warm(extraUrls) {
  const cache = await caches.open(CACHE);
  const bundle = await bundleUrls(cache);
  await addMissing(cache, bundle);

  // 지난 배포의 번들은 치웁니다(이름에 해시가 붙어 배포마다 새 파일이 쌓입니다).
  if (bundle.length) {
    const current = new Set(bundle);
    for (const request of await cache.keys()) {
      if (new URL(request.url).pathname.includes("/assets/") && !current.has(request.url)) {
        await cache.delete(request);
      }
    }
  }

  await addMissing(cache, extraUrls.filter(isOurs));
  await addMissing(cache, await fontUrls(cache));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // HTTP 캐시를 건너뛰고 받습니다 — 안 그러면 방금 배포했는데도 10분 묵은 index.html 을
      // 껍데기로 담을 수 있습니다(GitHub Pages 는 max-age=600).
      await cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" })));
      // 방금 받은 index.html 이 가리키는 번들까지 지금 담습니다. 못 담아도 설치는 됩니다.
      await addMissing(cache, await bundleUrls(cache)).catch(() => undefined);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const key of await caches.keys()) {
        if (key === CACHE) continue;
        // 지우기 전에, 이름이 곧 내용인 파일은 새 캐시로 옮깁니다.
        try {
          const old = await caches.open(key);
          for (const request of await old.keys()) {
            if (!KEEP_ACROSS_VERSIONS.test(new URL(request.url).pathname)) continue;
            if (await cache.match(request, ANY_VARY)) continue;
            const response = await old.match(request, ANY_VARY);
            if (response) await cache.put(request, response);
          }
        } catch {
          // 옮기다 실패해도 지우기는 계속합니다 — 필요한 건 warm 이 다시 받습니다.
        }
        await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "warm") return;
  const urls = Array.isArray(event.data.urls) ? event.data.urls.filter((url) => typeof url === "string") : [];
  event.waitUntil(warm(urls).catch(() => undefined));
});

/**
 * 문서는 네트워크 우선 — 배포 직후 낡은 화면이 뜨지 않게.
 *
 * 단, **3초 안에 못 받으면 저장해 둔 화면을 먼저 띄웁니다.** 와이파이에 붙어는 있는데
 * 인터넷이 안 되는 상태(행사장에서 흔합니다)에서는 요청이 실패하지도 않고 수십 초를
 * 매달려 있어서, 실패를 기다렸다 캐시로 넘어가는 방식이면 그동안 빈 화면입니다.
 * 받던 응답은 버리지 않고 끝까지 받아 다음 실행 때 씁니다.
 */
async function handleNavigate(event) {
  const request = event.request;
  const cache = await caches.open(CACHE);
  const saved =
    (await cache.match(request, { ignoreSearch: true, ignoreVary: true })) ||
    (await cache.match(scopeUrl("./index.html"), ANY_VARY));

  const fresh = fetch(request).then(async (response) => {
    if (response.ok) {
      // 번들 주소를 읽는 기준본(index.html)도 함께 최신으로 바꿔 둡니다.
      await cache.put(request, response.clone());
      await cache.put(scopeUrl("./index.html"), response.clone());
    }
    return response;
  });

  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => undefined));
  return Promise.race([
    // 서버가 오류 화면(5xx 등)을 보내도 저장해 둔 화면이 낫습니다.
    fresh.then((response) => (response.ok ? response : saved)).catch(() => saved),
    new Promise((resolve) => setTimeout(() => resolve(saved), NAVIGATE_TIMEOUT_MS)),
  ]);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !isOurs(request.url)) return;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigate(event));
    return;
  }

  // 나머지는 캐시 우선. 없으면 받아서 담습니다(성공 응답만).
  event.respondWith(
    caches.match(request, ANY_VARY).then(
      (hit) =>
        hit ||
        fetch(request).then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
          }
          return response;
        }),
    ),
  );
});
