import type { Frame } from "../types";

// 프레임 = **인화물의 옷차림**(바탕색·글자색·장식)입니다. 앱 화면 색은 여기서 오지 않고
// styles.css 의 고정 팔레트를 씁니다 — 프레임을 바꿔도 앱 인터페이스는 그대로입니다.
// 대신 프레임 선택 화면이 인화물 미리보기(components/Previews)를 보여줍니다.
//
// surface/onAccent 같은 화면 전용 색은 여기 없습니다. 합성기(lib/compose)와 장식(lib/decor)이
// 쓰는 색만 둡니다: paper · mat · ink · sub · accent.
export const FRAMES: Frame[] = [
  // ── 지금 쓰는 철·행사 프레임 (2026-12) ──────────────────────────────
  // 꼬리표(tag)를 달아 손님 화면 맨 앞에 오게 합니다. 프레임이 열일곱 개라 뒤쪽은 옆으로 한참
  // 넘겨야 보이는데, 이 둘은 학년 말·성탄에 바로 찾아 써야 합니다.
  // (철이 지나면 관리자 화면의 「손님에게 보여줄 프레임」에서 빼면 됩니다.)
  {
    // 학급 기념 프레임. **반 이름을 바꾸려면 아래 lettering.main 한 줄만 고치면 됩니다**
    // (예: ["나의", "1학년 5반"]). 배열의 한 칸이 줄을 바꿔도 되는 덩어리입니다.
    key: "seasons",
    name: "사계절 · 2학년 3반",
    hint: "사계절 내내 고마웠어",
    paper: "#fffaf2",
    mat: "#f3ebdd",
    ink: "#2b3254",
    sub: "#7c819b",
    accent: "#f0895a",
    decor: "seasons",
    titleFont: "sans",
    photoRadius: 14,
    tag: "우리 반",
    lettering: {
      lead: ["사계절 내내", "고마웠어."],
      main: ["나의", "2학년 3반"],
      leadFont: "hand",
      ornament: 0.62,
    },
  },
  {
    // 성탄 프레임. 이름 자리에만 "Merry Christmas" 가 들어가고, 사진 아래 문구는
    // 손님이 평소처럼 적습니다. 윈터 스노우(하늘빛 눈)와 겹치지 않게 빨강·금·크림으로 갑니다.
    key: "xmas",
    name: "메리 크리스마스",
    hint: "전구 불빛처럼 따뜻하게",
    paper: "#9c1f2b",
    mat: "#7c1622",
    ink: "#fff4dc",
    sub: "#f3cf8a",
    accent: "#ffd76a",
    decor: "xmas",
    titleFont: "serif",
    photoRadius: 10,
    tag: "성탄",
    title: "Merry Christmas",
  },
  {
    key: "arcade",
    name: "네온 아케이드",
    hint: "신나고 톡톡 튀게",
    paper: "#0d0b26",
    mat: "#2b2668",
    ink: "#ffffff",
    sub: "#38e8ff",
    accent: "#ff4d9d",
    decor: "arcade",
    titleFont: "sans",
    photoRadius: 20,
  },
  {
    key: "riso",
    name: "리소 페이퍼",
    hint: "따뜻하고 힙하게",
    paper: "#f4ecdc",
    mat: "#c9d4f0",
    ink: "#1f3a8a",
    sub: "#5a6ba8",
    accent: "#f2622e",
    decor: "riso",
    titleFont: "sans",
    photoRadius: 4,
  },
  {
    key: "mono",
    name: "모노크롬 스튜디오",
    hint: "격식 있고 차분하게",
    paper: "#12100e",
    mat: "#3f3a34",
    ink: "#f2ede3",
    sub: "#8a8175",
    accent: "#b4483a",
    decor: "classic",
    titleFont: "serif",
    photoRadius: 2,
  },
  {
    key: "film",
    name: "필름 스트립",
    hint: "레트로 필름처럼",
    paper: "#1a1a1a",
    mat: "#454540",
    ink: "#f5f5f0",
    sub: "#9a9a92",
    accent: "#e8c547",
    decor: "film",
    titleFont: "mono",
    photoRadius: 6,
  },
  {
    key: "soda",
    name: "소다 팝",
    hint: "상큼하고 시원하게",
    paper: "#eaf6ff",
    mat: "#c4e2f7",
    ink: "#123a5c",
    sub: "#5b7f9c",
    accent: "#ff9f1c",
    decor: "soda",
    titleFont: "sans",
    photoRadius: 24,
  },
  {
    key: "blossom",
    name: "체리 블라썸",
    hint: "사랑스럽고 보드랍게",
    paper: "#fff0f3",
    mat: "#f9d3de",
    ink: "#6b1f38",
    sub: "#a86379",
    accent: "#e0518a",
    decor: "blossom",
    titleFont: "serif",
    photoRadius: 24,
  },
  {
    key: "forest",
    name: "포레스트",
    hint: "깊고 고요하게",
    paper: "#16302a",
    mat: "#356054",
    ink: "#f0ece0",
    sub: "#94b3a5",
    accent: "#8fd694",
    decor: "forest",
    titleFont: "serif",
    photoRadius: 14,
  },
  {
    key: "kraft",
    name: "크래프트 노트",
    hint: "손편지처럼 소박하게",
    paper: "#e0cfae",
    mat: "#c2ab84",
    ink: "#3b2f21",
    sub: "#7b6a52",
    accent: "#c25b2e",
    decor: "kraft",
    titleFont: "hand",
    photoRadius: 8,
  },
  {
    key: "sticker",
    name: "password: JESUS",
    hint: "2026 여름수련회",
    paper: "#b9c4e6",
    mat: "#f5eedc",
    ink: "#1a1a1a",
    sub: "#3f5aa6",
    accent: "#f2549a",
    decor: "sticker",
    titleFont: "sans",
    photoRadius: 16,
    textPlate: true, // 바탕이 알록달록해서 글자를 흰 라벨판에 올려야 읽힙니다
    // 로고가 주인공이라 이름·문구 대신 이 그림들이 들어갑니다.
    // 주제는 아래(가장 넓은 여백), 행사 태그는 위(두 번째 여백)로 나눠 담습니다.
    logo: "frames/pj-logo-v2.png",
    badge: "frames/pj-tag-v2.png",
  },
  // ── 계절·행사 6종 (2026-07) ─────────────────────────────────────────
  // 학사일정을 따라 채웠습니다: 여름·가을·겨울·별밤(수련회)·축하(졸업/입학/생일)·교실.
  // 기존 9종과 팔레트가 겹치지 않게 갈랐습니다 — 소다(하늘+주황)↔오션(민트+코랄),
  // 리소(크림+주황)↔어텀(모래+적갈), 포레스트(밤 숲 초록)↔칠판(낮 칠판 초록+나무테).
  {
    key: "ocean",
    name: "오션 웨이브",
    hint: "여름 바다처럼 시원하게",
    paper: "#dcf2ee",
    mat: "#a9dcd6",
    ink: "#0a4a5c",
    sub: "#3f8fa0",
    accent: "#ff6b5e",
    decor: "ocean",
    titleFont: "sans",
    photoRadius: 18,
  },
  {
    key: "autumn",
    name: "어텀 리프",
    hint: "가을빛으로 포근하게",
    paper: "#f8ecd8",
    mat: "#ead3ab",
    ink: "#59331d",
    sub: "#a1743e",
    accent: "#cf4520",
    decor: "autumn",
    titleFont: "serif",
    photoRadius: 10,
  },
  {
    key: "snow",
    name: "윈터 스노우",
    hint: "눈 내리는 날처럼 하얗게",
    paper: "#edf4fb",
    mat: "#d6e6f5",
    ink: "#1f3d63",
    sub: "#6f90b8",
    accent: "#4e86c9",
    decor: "snow",
    titleFont: "serif",
    photoRadius: 16,
  },
  {
    key: "starry",
    name: "스타리 나이트",
    hint: "별이 쏟아지는 밤처럼",
    paper: "#131c40",
    mat: "#2c3768",
    ink: "#f6f2e4",
    sub: "#93a3d6",
    accent: "#ffd166",
    decor: "starry",
    titleFont: "serif",
    photoRadius: 12,
  },
  {
    key: "confetti",
    name: "콘페티 팝",
    hint: "축하하는 날, 팡파레처럼",
    paper: "#fffaf0",
    mat: "#ffe4ec",
    ink: "#34315e",
    sub: "#8d89b5",
    accent: "#ef476f",
    decor: "confetti",
    titleFont: "sans",
    photoRadius: 20,
  },
  {
    key: "chalk",
    name: "칠판 낙서",
    hint: "교실 칠판에 낙서하듯",
    paper: "#35544a",
    mat: "#4a6a5c",
    ink: "#f6f3e9",
    sub: "#a9c2b4",
    accent: "#f4d35e",
    decor: "chalk",
    titleFont: "hand",
    photoRadius: 8,
  },
];

/** 처음 켰을 때 골라져 있는 프레임. 목록 순서와 무관하게 고정합니다(관리자 화면에서 바꿀 수 있음). */
export const DEFAULT_FRAME = "arcade";

/**
 * 문구가 프레임에 박혀 있어(로고 그림 또는 고정 문구) 이름·영문 문구·아래 문구를 안 쓰는지.
 * 이런 프레임에서는 "사진 아래 문구" 입력칸이 아무 일도 하지 않으므로 화면에서 감춥니다.
 */
export const hasFixedText = (frame: Frame) => !!(frame.logo || frame.lettering);

/** 프레임 카드에 붙일 꼬리표. 있으면 그 프레임은 손님 화면 맨 앞에 옵니다. */
export const frameTag = (frame: Frame): string | null => frame.tag ?? (frame.logo ? "행사" : null);

export const findFrame = (key: string): Frame =>
  FRAMES.find((frame) => frame.key === key) ??
  FRAMES.find((frame) => frame.key === DEFAULT_FRAME) ??
  FRAMES[0];

/**
 * 인화물에 쓰는 글꼴. 폰트 파일은 public/fonts 에 자가호스팅합니다(오프라인 PWA 라 CDN 불가).
 *
 * serif 를 예전에는 `'Apple SD Gothic Neo', Georgia, serif` 로 뒀는데, 맨 앞이 산세리프라
 * 세리프 프레임(모노크롬·블라썸·포레스트)이 전혀 세리프로 안 나왔습니다 — 스택 앞에는
 * 반드시 그 갈래의 폰트를 둬야 합니다. AppleMyungjo 는 iPad 기본 탑재 한글 명조라 예비로 둡니다.
 */
export const FONT_STACKS: Record<Frame["titleFont"], string> = {
  sans: "'Paperlogy', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', sans-serif",
  serif: "'Gowun Batang', 'AppleMyungjo', Georgia, 'Times New Roman', serif",
  // 한글은 등폭 글꼴이 마땅치 않아, 숫자·영문만 등폭으로 두고 한글은 본문 폰트로 떨어뜨립니다.
  mono: "ui-monospace, SFMono-Regular, Menlo, 'Paperlogy', monospace",
  hand: "'Gaegu', 'Paperlogy', cursive",
};
