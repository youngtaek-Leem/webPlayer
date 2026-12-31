# webPlayer — 웹 뮤직·비디오 플레이어

iOS 앱 `youngtaek-Leem/iCloudMusic`을 iOS Safari(홈 화면 웹 앱) 우선으로 옮긴 웹 플레이어입니다.
브라우저 파일/폴더 선택으로 미디어를 불러와 재생하고, 정규화된 요구사항(R1W–R29W)은 [`Requirement.md`](./Requirement.md)에 정리되어 있습니다.
현재 버전은 **1.0**이며, 앱의 시작 화면 하단과 폴더 메뉴 하단(`내 미디어 · 버전 1.0`)에서 확인할 수 있습니다.

## 주요 기능

- **미디어 목록**: `webkitdirectory` 폴더 선택(iOS 18.4+ / macOS Safari), 구형 iOS용 여러 파일 선택. mp3, m4a, wav, flac, aac, mp4, m4v, mov. 제목·아티스트·재생시간·앨범 아트·동영상 썸네일·오디오 포맷 정보 추출.
- **재생**: 재생/일시정지, 이전/다음(3초 규칙), −30초/+10초, 탐색 슬라이더(드래그 중 미리보기·손 뗄 때 반영), 1곡/전체 반복, 랜덤, 속도 0.5×–2×(피치 유지).
- **이어 듣기**: 곡별 마지막 재생 위치 저장, 세션 시작 후 폴더를 다시 선택하면 마지막 곡 자동 재개.
- **이퀄라이저**: 10밴드(32Hz–16kHz, −12…+12dB), 프리셋(Flat/음성 강조/베이스 강조/트레블 강조/사용자 설정), 사용자 프리셋 3슬롯 저장·불러오기·삭제, 마스터 게인(−12…0dB).
- **컴프레션**: 임계값·헤드룸·메이크업 게인·어택·릴리즈를 Web Audio `DynamicsCompressorNode`로 매핑(릴리즈 최대 1초). “음성 강조” 프리셋은 컴프레션을 기본으로 켭니다.
- **동영상**: 음악과 한 목록에서 재생, 전용 전체화면 오버레이(자동 숨김 3초, 길게 눌러 2배속, 실시간 스크럽), 동영상에서는 마스터 게인만 조절.
- **목록 관리**: 이름순/파일 크기순/최근 수정순/사용자화(드래그 편집), 즐겨찾기 및 즐겨찾기만 보기, 목록에서 제외/복원, 최근 폴더 5개, 다시 스캔, 폴더 접근 초기화.
- **PWA**: 매니페스트·apple-touch-icon·standalone·safe-area 대응. 서비스 워커와 오프라인 캐시는 1차 범위 밖입니다.

## 기술 스택

- React 19 + TypeScript + Vite 8 + Zustand 5 + `music-metadata` 13
- Web Audio API (`BiquadFilterNode` × 10, `DynamicsCompressorNode`, `GainNode`), HTMLMediaElement, Media Session API
- 테스트: Vitest(단위/UI) + Playwright(WebKit iPhone 15 · Chromium E2E)
- 저장: `localStorage`(Zustand persist), 브라우저 IndexedDB(폴더별 메타데이터 캐시)

## 시작하기

Node.js 22 이상이 필요합니다.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # 프로덕션 빌드(dist/)
npm run preview    # 빌드 미리보기
```

## 검증

```bash
npm run check      # typecheck + Vitest 전체
npm run fixtures   # ffmpeg 필요: e2e/fixtures 미디어 생성(gitignore 대상)
npm run test:e2e   # build + Playwright(WebKit/Chromium)
```

- 최초 1회 Playwright 브라우저 설치: `npx playwright install chromium webkit`
- `npm run fixtures -- --force`로 픽스처를 다시 만들 수 있습니다.
- E2E는 실제로 재생·일시정지를 확인하므로 헤드리스 브라우저의 자동 재생 정책에 따라 “재생” 버튼을 한 번 더 누르는 흐름을 포함합니다.

## 브라우저 지원 및 제약

- **iOS Safari 우선**: 폴더 선택은 iOS 18.4+의 `<input type="file" webkitdirectory multiple>`를 사용합니다. 그보다 오래된 iOS에서는 “파일 여러 개 선택”으로 대체합니다.
- **Chromium `showDirectoryPicker` 어댑터는 1차 범위 밖**입니다. Chromium에서도 `webkitdirectory` 입력을 통해 폴더를 선택할 수 있습니다.
- **폴더 접근은 세션마다 다시 선택해야 합니다.** 브라우저는 iOS의 보안 스코프 북마크처럼 폴더 접근 권한을 저장하지 못합니다. 그래서
  - 마지막으로 보던 목록은 IndexedDB 캐시로 즉시 보여 주고(상단 안내 배너 + “폴더 다시 선택”),
  - 행을 누르면 해당 폴더를 다시 선택하라는 안내와 함께 파일 선택기가 열리고,
  - 다시 선택하면 지문(크기·수정 시각)이 같은 파일은 메타데이터 추출을 생략합니다.
- **홈 화면에 추가한 웹 앱은 Safari와 저장소가 분리됩니다.** 홈 화면 앱에서 처음 열면 이전 Safari 탭의 캐시/설정이 보이지 않으며, 같은 이유로 폴더도 다시 선택해야 합니다.
- **파일 삭제는 불가능**합니다. 브라우저가 기기 파일을 삭제할 수 없으므로 “목록에서 제외”로 대체하고, 제외 목록은 저장되며 폴더 메뉴에서 되돌릴 수 있습니다.
- **동영상 전체화면**은 iOS Safari에 임의 요소 전체화면 API가 없어 고정 오버레이로 구현했습니다. 재생 중인 `<video>` 요소를 오버레이로 옮겨 끊김 없이 이어 재생합니다.
- **백그라운드/잠금 화면 제어**는 Media Session API가 지원되는 환경에서 최선 노력(best-effort)으로 동작합니다. CarPlay, AirPlay 라우트 선택, iCloud 다운로드 상태 표시는 지원하지 않습니다.
- **오프라인 동작**은 지원하지 않습니다(서비스 워커 없음).

### GitHub Pages 배포

`.github/workflows/deploy.yml`이 `main` 브랜치 푸시 또는 수동 실행 시 다음을 수행합니다.

1. `npm ci`
2. `npm run check`
3. `npm run build`
4. `actions/configure-pages` → `actions/upload-pages-artifact`(`dist/`)
5. `actions/deploy-pages`로 배포

저장소 설정에서 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 선택하면 됩니다.
`vite.config.ts`의 `base: './'` 덕분에 `https://<user>.github.io/<repo>/` 같은 프로젝트 하위 경로에서도 에셋이 상대 경로로 로드됩니다.

> **비공개 저장소 주의**: GitHub Pages는 공개 저장소에서는 무료지만, 비공개 저장소에서 Pages를 사용하려면 유료 플랜(Pro/Team/Enterprise)이 필요합니다. 이 저장소를 비공개로 유지하고 배포하려면 플랜을 확인하세요. 공개 저장소로 전환하거나 사설 호스팅(예: Cloudflare Pages, Netlify)을 사용하는 방법도 있습니다.

### 아이폰에서 앱처럼 사용하기

1. Safari에서 배포된 페이지를 엽니다.
2. 공유 버튼 → **홈 화면에 추가**.
3. 홈 화면 아이콘으로 실행하면 standalone 모드(주소 표시줄 없음)로 열립니다.
4. **폴더 선택하기**로 음악이 든 폴더(예: iCloud Drive의 폴더)를 고릅니다. iOS 파일 선택기에서 폴더를 선택할 수 있습니다.
5. 다음에 다시 열면 이전 목록이 캐시로 표시되고, 폴더를 한 번 더 선택하면 바로 이어서 재생됩니다.

## 저장 데이터

| 위치 | 키/스토어 | 내용 |
|---|---|---|
| `localStorage` | `webplayer.library.v1` | 현재 폴더 키/이름, 즐겨찾기, 제외 ID, 사용자 순서, 정렬 옵션, 즐겨찾기만 보기, 최근 폴더(최대 5) |
| `localStorage` | `webplayer.effects.v1` | EQ 밴드 게인, 프리셋 ID, 컴프레션 사용 여부·설정, 마스터 게인, 저장 프리셋 3슬롯 |
| `localStorage` | `webplayer.positions.v1` | 곡별 마지막 재생 위치, 마지막 재생 곡 ID |
| IndexedDB | DB `webplayer` / 스토어 `folder-cache` | 폴더별 미디어 메타데이터 캐시(앨범 아트 포함) |

## 프로젝트 구조

```text
src/
  App.tsx                 앱 셸(오버레이·라이브러리 초기화·동영상/재생 화면 전환)
  audio/effectsMath.ts    EQ·컴프레션·마스터 게인 순수 계산/정규화
  library/
    libraryController.ts  폴더 선택·스캔·캐시·재생/제외/초기화 오케스트레이션
    scanner.ts            메타데이터/아트워크/동영상 썸네일 추출
    cache.ts              IndexedDB 폴더 캐시
    media.ts, scanPlan.ts, sort.ts, view.ts, artwork.ts
  playback/
    engine.ts             오디오/동영상 요소 + Web Audio 체인, 큐·모드·이어재생·스크럽·Media Session
    queue.ts              큐/탐색/이어재생/속도 순수 규칙
  platform/
    folderPicker.ts       <input type="file"> 폴더/개별 파일 선택기
    fileRegistry.ts       현재 세션의 File 객체 레지스트리
  stores/                 Zustand 스토어(effects, library, playback, positions, ui)
  ui/                     LibraryScreen, NowPlaying, MiniPlayer, EqualizerSheet, VideoFullscreen, Sheet, RangeSlider, ...
  version.ts              빌드 시 주입된 package.json 버전(`__APP_VERSION__`)과 표시 라벨
  styles.css              iOS 스타일 UI, safe-area, 다크 모드
tests/                    Vitest 단위/UI 테스트 (node + jsdom, fake-indexeddb)
e2e/                      Playwright E2E + 픽스처 생성 스크립트 호출
scripts/
  generate-fixtures.mjs   ffmpeg로 E2E용 WAV/MP4 생성
public/                   아이콘·매니페스트
```

요구사항별 구현 위치와 원본 iOS 사양과의 차이는 [`Requirement.md`](./Requirement.md)를 참고하세요.
