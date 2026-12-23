// 앱 전체가 공유하는 타입. 설정(config/*)은 전부 데이터이고, 그리기 코드(lib/compose)는
// 이 타입만 보고 동작하도록 해서 프레임·레이아웃을 추가할 때 그리기 코드를 안 고쳐도 되게 합니다.

/** 손님이 지나는 화면. start→shape→frame→camera→(swap)→result 순서이고, admin 은 운영자용. */
export type Phase = "start" | "shape" | "frame" | "camera" | "swap" | "result" | "admin";

/** 전면 카메라(렌즈)가 **지금** 있는 화면 가장자리 — "여기를 봐요!" 를 그쪽 화면 끝에 붙여 시선을 렌즈로 모읍니다. */
export type CamEdge = "top" | "right" | "bottom" | "left";

/**
 * 렌즈가 **기기 몸체**의 어느 변에 있는지 — 기기를 바로 세운 방향(window.orientation 0) 기준.
 * 화면의 변(CamEdge)은 기기를 돌릴 때마다 바뀌지만 이 값은 기기마다 하나라, 이것과 지금 돌아간 각도로
 * 화면의 변을 계산합니다(lib/lens). 가로·세로별로 화면의 변을 저장하던 예전 방식은 반대로 돌려 세운
 * 가로(렌즈가 왼쪽·오른쪽)를 가리지 못했습니다.
 */
export type LensSide = CamEdge;

/** 관리자 설정값. "auto" 는 기기를 보고 짐작하고(lib/lens 의 guessLensSide), 관리자가 렌즈 쪽을 누르면 그 변이 저장됩니다. */
export type LensSetting = LensSide | "auto";

/** 인화물 장식 스타일. lib/decor.ts 가 이 값에 따라 바탕과 사진칸을 다르게 꾸밉니다. */
export type Decor =
  | "plain"
  | "classic"
  | "arcade"
  | "riso"
  | "film"
  | "soda"
  | "blossom"
  | "forest"
  | "kraft"
  | "sticker"
  | "ocean"
  | "autumn"
  | "snow"
  | "starry"
  | "confetti"
  | "chalk"
  | "seasons"
  | "xmas";

export type FontKey = "sans" | "serif" | "mono" | "hand";

/**
 * 인화물(종이)의 옷차림. **앱 화면 색과는 무관합니다** — 앱 인터페이스는 styles.css 에
 * 고정된 한 가지 팔레트를 쓰고, 프레임은 오직 인쇄되는 결과물에만 적용됩니다.
 * 그래서 프레임을 고르는 자리에서는 반드시 인화물 미리보기를 함께 보여줘야 합니다.
 */
export type Frame = {
  key: string;
  name: string;
  hint: string;
  /** 인화물 바탕색 */
  paper: string;
  /** 사진 셀 뒤에 깔리는 색 (사진이 덮기 전 잠깐 보입니다) */
  mat: string;
  ink: string;
  sub: string;
  accent: string;
  decor: Decor;
  titleFont: FontKey;
  photoRadius: number;
  /**
   * 글자를 흰 라벨판 위에 얹을지. 바탕이 알록달록한 프레임은 이걸 켜야 글자가 읽힙니다
   * (스티커 콜라주처럼). 켜지 않으면 종이 위에 바로 씁니다.
   */
  textPlate?: boolean;
  /**
   * 인화물에 얹을 로고 이미지(public 기준 경로). 지정하면 **이름·영문 문구·아래 문구 대신**
   * 이 그림이 들어갑니다 — 행사 로고가 주인공인 프레임용입니다. 날짜 도장은 그대로 찍힙니다.
   * 사진이 없는 가장 넓은 여백을 찾아 그 안에 맞춰 넣으므로 레이아웃마다 자리가 달라집니다.
   */
  logo?: string;
  /**
   * 로고와 짝을 이루는 작은 표식(행사 태그 등). 두 번째로 넓은 여백에 들어갑니다 —
   * 세로 스트립이면 머리 쪽입니다. 로고가 있을 때만 그립니다.
   */
  badge?: string;
  /**
   * 프레임 고르기 화면에서 카드에 붙는 짧은 꼬리표(예: "행사", "성탄"). 꼬리표가 있는 프레임은
   * 목록 맨 앞에 옵니다 — 오늘 쓰려고 켜 둔 철·행사 프레임이 손님 눈에 먼저 들어오게.
   * 로고가 있는 프레임은 따로 적지 않아도 "행사"가 붙습니다.
   */
  tag?: string;
  /**
   * 이 프레임에서만 **이름 자리에 대신 찍는 글**(예: "Merry Christmas").
   * 관리자가 정한 이름(기본 "우리들의 순간")을 덮어쓸 뿐이라, 영문 문구와 손님이 적는
   * 사진 아래 문구는 평소처럼 들어갑니다.
   */
  title?: string;
  /**
   * 프레임에 박아 넣는 문구(학급 기념·절기처럼 **문구가 주인공인 프레임**용).
   * 지정하면 손님이 적는 "사진 아래 문구" 대신 이 글이 들어가고, 입력칸은 화면에서 감춰집니다.
   * 날짜 도장은 그대로 찍힙니다.
   */
  lettering?: Lettering;
};

/**
 * 프레임 고정 문구. 배열의 한 칸이 **끊어도 되는 덩어리**입니다 — 자리가 넓으면 한 줄로 잇고,
 * 좁으면 덩어리마다 줄을 바꿉니다(낱말 중간에서는 절대 안 끊습니다).
 * 문구를 바꾸려면 config/frames.ts 에서 이 값만 고치면 됩니다.
 */
export type Lettering = {
  /**
   * 먼저 읽히는 작은 줄(들머리) — 두 번째로 넓은 여백에 들어갑니다(세로 4컷이면 머리 쪽).
   * 비워 두면 그 자리에는 평소처럼 관리자가 정한 이름·영문 문구가 찍힙니다.
   */
  lead?: string[];
  /** 크게 쓰는 줄(주제) — 가장 넓은 여백에 들어갑니다(세로 4컷이면 발치). */
  main: string[];
  /** 들머리 글꼴. 기본은 손글씨. */
  leadFont?: FontKey;
  /** 주제 글꼴. 기본은 프레임의 titleFont. */
  mainFont?: FontKey;
  /**
   * 주제 아래에 장식 한 줄(작은 그림들)을 둘 자리를 남길지 — 주제 글자 크기 대비 높이 배율.
   * 자리가 모자라 글자가 눈에 띄게 작아질 때는 줄을 포기하고, 장식은 글자 양옆으로 갑니다.
   */
  ornament?: number;
};

export type LayoutCell = { x: number; y: number; w: number; h: number };

/** 인화물 위 텍스트 한 줄. y 는 조각(tile) 좌표계, size 는 300dpi 기준 px. */
export type TextSlot = {
  x: number;
  y: number;
  size: number;
  maxWidth?: number;
  /**
   * 글이 길 때 나눠 적어도 되는 줄 수(기본 1). 위아래로 여유가 있는 자리에만 2 를 줍니다 —
   * 한 줄로 줄이면 깨알만 해지는 글을 낱말 사이에서 두 줄로 나눠 제 크기에 가깝게 찍습니다.
   */
  maxLines?: number;
};

export type Layout = {
  key: string;
  name: string;
  hint: string;
  /** 인쇄 용지 크기(인치) — @page size 와 캔버스 크기를 여기서 끌어냅니다. */
  paper: { w: number; h: number };
  /** 반복되는 조각 하나의 논리 크기(300dpi px) */
  tile: { w: number; h: number };
  /** 용지 위 조각들의 좌상단 위치. 길이 2 면 같은 내용이 두 벌 찍혀 잘라 나눠 갖습니다. */
  tiles: { x: number; y: number }[];
  /** 조각 좌표계 안의 사진 칸. 길이가 곧 필요한 사진 수입니다. */
  cells: LayoutCell[];
  title: TextSlot;
  tagline: TextSlot;
  caption: TextSlot;
  stamp: TextSlot;
  /** 잘라내는 안내선 방향 — 조각이 둘일 때만 그립니다. */
  cut: "vertical" | "horizontal" | null;
};

/** 색조 띠 — 보정 앱의 HSL 패널과 같은 여덟 구간. 살색은 orange(주황)에 들어갑니다. */
export type HueBand = "red" | "orange" | "yellow" | "green" | "aqua" | "blue" | "purple" | "magenta";

/** 한 색조 띠의 조정. hue 는 도(°) 이동, sat·lum 은 -1~1. */
export type HslTweak = { hue?: number; sat?: number; lum?: number };

/**
 * 룩(색 보정) 정의. 보정 앱의 "프리셋"에 해당하며, 전부 lib/filmGrade 가 3D 룩업표로 구워
 * 미리보기와 결과물에 **같은 표**를 씁니다 — 그래서 화면에서 본 색이 그대로 인화됩니다.
 *
 * 적용 순서: 색조별 조정(hsl) → 채도·생동감 → 채널별 톤커브(r·g·b) → 분리 톤(split) → 페이드.
 * 톤커브는 제어점(0~1, 같은 간격) 사이를 **부드러운 단조 곡선**으로 잇습니다 — 선형으로 이으면
 * 제어점마다 계조가 꺾여 피부 같은 완만한 면에 띠가 집니다.
 */
export type FilmGrade = {
  r: number[];
  g: number[];
  b: number[];
  /** 채도 (1 = 그대로). 커브보다 먼저 적용됩니다. */
  saturation?: number;
  /** 생동감(-1~1). 채도가 낮은 색을 더 많이 올리고 살색은 덜 건드립니다 — 채도보다 티가 덜 나게 쨍해집니다. */
  vibrance?: number;
  /** 색조별 조정 — 예: 초록을 빼고 살색을 밝히기. */
  hsl?: Partial<Record<HueBand, HslTweak>>;
  /** 분리 톤 — 그림자·밝은 부분을 서로 다른 색조(°)로 물들입니다. 세기 0~1. */
  split?: { shadows?: [hue: number, amount: number]; highlights?: [hue: number, amount: number] };
  /** 페이드(0~1) — 검정을 부드럽게 들어 올려 바랜 느낌. 흰색은 그대로 둡니다. */
  fade?: number;
  /** 비네트(0~1) — 가장자리를 살짝 어둡게. 시선을 가운데(얼굴)로 모읍니다. */
  vignette?: number;
  /** 그레인 세기(0~1). 미리보기엔 안 보이는 미세 질감이라 결과물에만 넣습니다. */
  grain?: number;
  /** 그레인 알갱이 크기(px, 결과물 기준). 기본 1.6 — 1 이면 디지털 노이즈처럼 보입니다. */
  grainSize?: number;
};

export type FilterDef = {
  key: string;
  name: string;
  /** 결과물에 굽는 기본 보정(CSS filter 문법) */
  css: string;
  /** 라이브 미리보기용. 없으면 css 를 씁니다. */
  previewCss?: string;
  /** 뽀샤시 글로우 세기(0~1) — 밝은 부분을 흐리게 덧입혀 은은히 번지게 합니다. */
  bloom?: number;
  /** 필름 톤커브. 있으면 css 보정 뒤에 이어서 적용됩니다. */
  film?: FilmGrade;
};

/** 관리자 모드에서 저장하는 운영 설정. localStorage 에 통째로 보관합니다. */
export type Settings = {
  /** 인화물 상단에 찍히는 이름. 학교·행사에 맞게 바꿔 씁니다. */
  title: string;
  /** 이름 아래 작은 영문 문구 */
  tagline: string;
  /** 사진 아래 문구 (촬영자가 바꿀 수 있고, 여기 값이 기본값) */
  caption: string;
  /** 한 번에 인쇄할 매수 */
  copies: number;
  /** 촬영 컷 수. 레이아웃이 필요한 수보다 많으면 고르는 화면이 뜹니다. */
  shootCount: number;
  /** 렌즈가 기기의 어느 변에 있는지 — 촬영 중 "여기를 봐요!" 가 그 옆 화면 끝에 붙습니다. */
  lens: LensSetting;
  /** 촬영 카운트다운 초 */
  countdown: number;
  /** 완성·선택·촬영 대기 화면 방치 시 자동 초기화까지 걸리는 초 (촬영 시퀀스 중엔 제외) */
  idleSeconds: number;
  /** 손님에게 보여줄 프레임 목록(비우면 전부) */
  enabledFrames: string[];
  enabledLayouts: string[];
  /** 손님에게 보여줄 필터 목록(비우면 기본 여덟 — 원본·화사·따뜻한 날·여름·팝·노을·빈티지·흑백) */
  enabledFilters: string[];
  defaultFrame: string;
  defaultLayout: string;
  /** 관리자 화면 잠금 PIN */
  pin: string;
  /** 촬영 과정 타임랩스 저장 버튼 노출 여부 */
  timelapse: boolean;
  /** 피부 보정 세기(0~100, 0 이면 끔). 결과물에만 적용되고 미리보기에는 안 걸립니다. */
  skinSmooth: number;
};
