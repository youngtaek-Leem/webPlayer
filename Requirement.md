# Requirement.md — 내 미디어 (웹 뮤직·비디오 플레이어)

## 1. 개요 및 목표

iCloud Drive의 음악·동영상을 재생하던 iOS 앱 `youngtaek-Leem/iCloudMusic`을 **iOS Safari 우선의 웹 앱**으로 옮긴다.
브라우저에서 폴더(또는 여러 파일)를 선택해 라이브러리를 만들고, 아이폰 화면에 최적화된 UI로 재생·탐색·반복·랜덤·즐겨찾기·이퀄라이저·컴프레션·재생 속도·동영상 전체화면을 제공한다.
GitHub Pages(정적 호스팅)에 배포하고, iOS에서는 “홈 화면에 추가”로 standalone 앱처럼 사용하는 것을 목표로 한다.

**원본 사양과의 관계**: 요구사항 번호는 원본 iOS 사양(R1–R29)과의 추적을 위해 `R#W`로 대응시키고, 웹에서 성립하지 않거나 범위 밖인 항목은 3절에 차이점으로 명시한다. 원본 R30(AirPlay)은 웹 범위에서 제외한다.

## 2. 기능 요구사항

| # | 요구사항 | 구현 위치 | 상태 / 검증 |
|---|---|---|---|
| R1W | 사용자가 선택한 폴더(또는 개별 선택한 파일)의 지원 미디어 목록을 표시한다. 오디오: mp3, m4a, wav, flac, aac. 동영상: mp4, m4v, mov. 폴더 선택은 `<input type="file" webkitdirectory multiple>`(iOS 18.4+/Safari), 구형 iOS용 “파일 여러 개 선택”은 다중 파일 입력이다. 파일 ID는 NFC 정규화 상대 경로, 폴더 키는 최상위 폴더명, 개별 파일은 `__files__` 버킷(표시명 “선택한 파일”). 지원하지 않는 확장자는 무시하고, 지원 파일이 하나도 없으면 오류 배너를 띄운다. 메타데이터(제목·아티스트·재생시간·커버·포맷·동영상 썸네일)를 추출하고, 제목 태그가 없으면 확장자를 뺀 파일명을 쓴다. | `src/platform/folderPicker.ts`, `src/library/media.ts`, `src/library/scanPlan.ts`, `src/library/scanner.ts`, `src/library/libraryController.ts`, `src/ui/LibraryScreen.tsx` | 구현 완료. 단위/UI/E2E(WebKit·Chromium) 통과. 실제 iOS 파일 선택기 동작은 실기기 확인 대기 |
| R2W | ··· 폴더 메뉴에서 “최근 폴더” 최대 5개를 최신순으로 보여 준다(중복은 맨 앞으로, 초과 시 가장 오래된 항목 제거, 현재 폴더 표시, 탭하면 선택기를 다시 열며 안내 배너 표시, 취소하면 안내 유지, “폴더 접근 초기화” 후에도 최근 폴더는 유지). 폴더 접근은 브라우저가 세션 간 보존하지 못하므로 새 세션에서는 다시 선택해야 한다(캐시 미리보기와 재선택 안내로 보완, R28W). | `src/stores/libraryStore.ts`(`addRecentFolder`, `MAX_RECENT_FOLDERS = 5`), `src/library/libraryController.ts`(`openFolderPicker`), `src/ui/LibraryScreen.tsx` | 구현 완료. 단위/UI/E2E 통과. 실기기 확인 대기 |
| R3W | 곡 재생: 재생/일시정지. 오디오는 `<audio>` → Web Audio 체인으로 재생한다. 브라우저 자동 재생 정책으로 `play()`가 거부되면 `autoplayBlocked`를 표시하고, 미니 플레이어 “탭하여 이어 듣기” 강조 버튼과 재생 화면 안내로 다시 재생할 수 있게 한다. | `src/playback/engine.ts`(`playQueue`, `togglePlayPause`, `startPlayback`), `src/stores/playbackStore.ts`, `src/ui/MiniPlayer.tsx`, `src/ui/NowPlaying.tsx` | 구현 완료. 단위/UI/E2E(실제 WAV 재생·일시정지) 통과. 실기기 확인 대기 |
| R4W | 이전/다음 이동. 이전 버튼은 재생 위치 3초 초과 시 현재 곡을 처음으로 되감고, 3초 이하이면 이전 곡으로 간다. 수동 선택/이전·다음 이동은 저장 위치에서 이어 재생(R14W), 자연 종료로 자동 다음 곡으로 넘어갈 때는 항상 처음부터 재생한다. 1곡 반복 중 수동 “다음”은 다음 곡으로 넘어간다. | `src/playback/engine.ts`(`next`, `previous`, `handleEnded`), `src/playback/queue.ts`(`nextIndex`, `manualNextIndex`, `prevIndex`, `isRestartCurrent`) | 구현 완료. 단위/UI/E2E 통과 |
| R5W | 뒤로 30초 / 앞으로 10초 탐색 버튼과 재생 위치 슬라이더. 슬라이더 드래그 중에는 시간 라벨만 미리 보여 주고 손을 뗄 때 탐색을 반영한다. 키보드/보조기술 조작은 즉시 반영한다. 범위는 0…길이로 클램프한다(일반 재생 화면은 릴리스 시 이동). 단 상대 이동(±30/±10초)은 길이의 0.05초 앞에서 멈춘다 — WebKit에서 정확히 끝으로 탐색하면 즉시 `ended`가 발생해 곡이 건너뛰는 것처럼 보이기 때문. | `src/playback/engine.ts`(`seekBy`, `seekTo`), `src/playback/queue.ts`(`seekTarget`, `SEEK_END_EPSILON_SECONDS`), `src/ui/RangeSlider.tsx`, `src/ui/NowPlaying.tsx` | 구현 완료. 단위/UI/E2E 통과 |
| R6W | 1곡 반복 모드. 자연 종료 시 같은 곡을 0초부터 다시 재생한다. | `src/playback/engine.ts`(`handleEnded`), `src/playback/queue.ts`(`REPEAT_CYCLE`) | 구현 완료. 단위/UI/E2E(모드 순환) 통과 |
| R7W | 전체 반복 모드. 마지막 곡 뒤에 첫 곡으로 돌아가고, 이전 버튼은 첫 곡에서 마지막 곡으로 순환한다. 반복 모드 버튼은 끔 → 전체 → 한 곡 순으로 순환한다. | `src/playback/queue.ts`(`nextIndex`, `prevIndex`, `nextRepeatMode`), `src/playback/engine.ts` | 구현 완료. 단위/UI/E2E 통과 |
| R8W | 랜덤 재생 모드. 큐 순서를 무작위로 다시 만들되 현재 곡을 맨 앞에 유지한다. 큐는 곡을 선택한 시점의 “현재 표시 목록”(정렬·필터·사용자 순서 반영)을 스냅샷으로 잡는다. | `src/playback/queue.ts`(`shuffleOrder`, `naturalOrder`), `src/playback/engine.ts`(`setShuffle`), `src/library/libraryController.ts`(`currentDisplayQueue`) | 구현 완료. 단위/UI/E2E 통과 |
| R9W | 즐겨찾기 등록/해제(목록 행 별 버튼, 재생 화면 별 버튼)와 “즐겨찾기만” 필터. 즐겨찾기는 `localStorage`에 유지한다. | `src/stores/libraryStore.ts`, `src/ui/SongRow.tsx`, `src/ui/NowPlaying.tsx`, `src/ui/LibraryScreen.tsx` | 구현 완료. 단위/UI/E2E 통과 |
| R10W | 목록에서 제외: 확인 대화상자에서 브라우저는 기기 파일을 삭제할 수 없음을 고지한 뒤 목록에서 숨기고 제외 ID를 저장한다. 원본 파일은 삭제되지 않으며, 폴더 메뉴의 “제외한 항목 되돌리기 (N)”로 복원한다. 제외하면 캐시·재생 위치·큐에서도 정리한다. (원본 R10의 “파일 삭제”를 웹 제약에 맞게 대체) | `src/library/libraryController.ts`(`excludeItem`, `restoreExcluded`), `src/stores/libraryStore.ts`(`excludedIds`), `src/ui/LibraryScreen.tsx`, `src/ui/NowPlaying.tsx` | 구현 완료. 단위/UI/E2E 통과 |
| R11W | 아이폰 화면 최적화 UI: safe-area inset, 다크 모드(`prefers-color-scheme`), 16px 입력 폰트(자동 확대 방지), 터치 친화 버튼, 바텀 시트/모달 스택(스크롤 잠금, Escape로 최상위 시트만 닫기). 한국어 UI 라벨(“내 미디어”, 정렬, 편집, 완료 등)은 원본 앱을 따른다. 앱 버전(`package.json` 1.0.0)을 시작 화면 하단과 폴더 메뉴 하단에 `버전 1.0`으로 표시한다. | `src/styles.css`, `src/ui/Sheet.tsx`, `src/ui/LibraryScreen.tsx`, `src/ui/NowPlaying.tsx`, `src/ui/EqualizerSheet.tsx`, `src/ui/VideoFullscreen.tsx`, `src/version.ts`, `vite.config.ts` | 구현 완료. UI/E2E(WebKit iPhone 15 뷰포트 포함) 통과. 실기기 레이아웃 확인 대기 |
| R12W | 백그라운드 재생·잠금 화면/제어센터 제어를 Media Session API와 Audio Session API로 지원한다. Safari 16.4+에서 `navigator.audioSession.type = 'playback'`을 설정해 Web Audio 체인이 화면 잠금·백그라운드에서도 계속 재생되고 무음 스위치에서도 소리가 나게 한다(미지원 브라우저는 생략). 통화·Siri 등으로 AudioContext가 `interrupted`/`suspended`가 되면 재생 시작 전과 포그라운드 복귀 시 `resume()`을 재시도한다. 다른 앱(YouTube 등)이 오디오를 가져간 뒤 돌아왔을 때 `running` 상태지만 출력이 끊긴 경우를 대비해, 일시정지 상태로 백그라운드에 다녀오거나 `interrupted`·컨텍스트 clock 정지가 감지되면 다음 재생 전에 `suspend()` → `resume()`으로 출력을 재연결하고 `playback` 세션을 다시 적용한다. 메타데이터(제목·아티스트·아트워크), 재생 상태, 위치 정보를 갱신하고 play/pause/이전/다음/앞뒤 탐색/특정 위치 탐색/stop 핸들러를 등록한다. 동영상은 WebKit 정책상 화면 잠금 시 일시정지된다(음악만 백그라운드 재생). CarPlay 연동은 범위 밖이다. | `src/playback/engine.ts`(`ensureInitialized`, `resumeContext`, `prepareAudioContextForPlayback`, `watchContextClock`, `visibilitychange`, `bindMediaSessionHandlers`, `updateMediaSession*`), `src/playback/audioSession.ts`(`enableBackgroundAudio`) | 구현 완료. 단위/UI/E2E 통과. iOS 실기기 백그라운드/잠금 화면·외부 앱 전환 후 재생 확인 대기 |
| R13W | 최소 PWA: 매니페스트(standalone, 테마/배경색, 192·512·1024 아이콘), apple-touch-icon(180), `apple-mobile-web-app-*` 메타, safe-area CSS. 서비스 워커·오프라인 캐시는 1차 범위 밖이며, GitHub Pages 하위 경로에서 동작하도록 상대 경로(`base: './'`)를 사용한다. (원본 R13 CarPlay는 범위 제외, 이 번호를 PWA 요구사항으로 재사용) | `index.html`, `public/manifest.webmanifest`, `public/icons/*`, `vite.config.ts`, `src/styles.css` | 구현 완료. 빌드 산출물 확인. 실기기 홈 화면 추가 확인 대기 |
| R14W | 곡별 마지막 재생 위치를 기억하고 `localStorage`에 유지한다. 수동 선택/이전·다음 이동 시 저장 위치에서 이어 재생한다. 단, 저장 위치가 3초 이하이거나 유효하지 않으면 처음부터, 길이에 가깝면 `길이 − 1초`로 제한한다. 자연 종료된 곡은 저장 위치를 지우고 다음에 처음부터 재생한다. | `src/playback/queue.ts`(`shouldResumeFromSaved`, `RESUME_MIN_SECONDS = 3`), `src/stores/positionsStore.ts`, `src/playback/engine.ts`(`saveCurrentPosition`) | 구현 완료. 단위/UI/E2E 통과 |
| R15W | 앱을 새로 열면 마지막으로 재생하던 곡을 폴더 재선택 후 자동으로 이어 재생한다. 캐시 미리보기 상태에서 마지막 재생 곡이 목록에 있으면 `resumeLast`를 예약하고, 폴더를 다시 선택하면 그 곡을 저장 위치에서 재생한다. 캐시 상태에서 다른 행을 누르면 해당 곡 재생을 예약하고 폴더 재선택 안내를 띄운다. 자동 재생이 차단되면 R3W의 안내를 표시한다. | `src/library/libraryController.ts`(`initializeLibrary`, `runPendingAction`, `playItemFromLibrary`), `src/stores/positionsStore.ts`(`lastPlayedId`), `src/ui/MiniPlayer.tsx` | 구현 완료. 단위/E2E 통과 |
| R16W | 곡 목록·미니 플레이어·재생 화면에 앨범 아트를 표시한다(오디오 파일의 내장 아트워크, 없으면 기본 아이콘). 동영상은 재생 화면에서 실제 영상으로 대체하고 목록·미니 플레이어에는 영상 뱃지와 썸네일(스캔 시 캔버스로 캡처)을 사용한다. | `src/library/scanner.ts`, `src/library/artwork.ts`, `src/ui/Artwork.tsx`, `src/ui/SongRow.tsx`, `src/ui/MiniPlayer.tsx`, `src/ui/NowPlaying.tsx` | 구현 완료. 단위/UI/E2E 통과. 실제 아트워크 파일 표시는 실기기 확인 대기 |
| R17W | 10밴드 이퀄라이저(32/64/125/250/500/1000/2000/4000/8000/16000Hz, 피킹 필터 Q=1.1). 밴드별 게인 −12…+12dB, 1dB 스텝. 내장 프리셋 Flat/음성 강조/베이스 강조/트레블 강조 및 밴드 직접 조절 시 “사용자 설정”. 설정은 `localStorage`에 유지한다. 밴드 슬라이더를 조절하면 프리셋 ID가 사용자 설정으로 바뀐다. | `src/audio/effectsMath.ts`(`EQ_FREQUENCIES`, `PRESET_GAINS`, `PRESET_NAMES`), `src/stores/effectsStore.ts`, `src/playback/engine.ts`(`applyEffects`), `src/ui/EqualizerSheet.tsx` | 구현 완료. 단위/UI/E2E 통과. 실제 음질 체감은 실기기 확인 대기 |
| R18W | 전체 재생 화면에 오디오 포맷 정보를 작은 글씨로 표시한다: 샘플링 레이트(kHz), 채널 수(모노/스테레오/…), 비트 깊이, 비트레이트(kbps). 값이 없는 항목은 생략한다. 비트레이트가 없으면 파일 크기와 재생시간으로 추정한다. | `src/library/scanner.ts`, `src/utils/format.ts`, `src/ui/NowPlaying.tsx` | 구현 완료. 단위/UI/E2E 통과 |
| R19W | 정렬 메뉴: 이름순(한국어 로케일, 숫자 인식), 파일 크기순(내림차순), 생성 날짜순(파일 수정 시각 내림차순, 라벨 “최근에 수정된 항목부터”), 사용자화. 사용자화일 때만(그리고 즐겨찾기만 보기가 아닐 때) 툴바에 “편집” 버튼이 보이고, 편집 모드에서 행 오른쪽 손잡이를 포인터로 위아래 드래그해 순서를 바꾼 뒤 “완료”로 저장한다. 순서·정렬 선택은 유지되며, 재스캔 시 사라진 항목은 제거하고 새 항목은 이름순으로 맨 아래에 추가한다. | `src/library/sort.ts`, `src/library/view.ts`, `src/stores/libraryStore.ts`(`startOrderEdit`, `moveDraftItem`, `commitOrderEdit`, `mergeCustomOrder`), `src/ui/LibraryScreen.tsx`, `src/ui/SongRow.tsx` | 구현 완료. 단위/UI/E2E(드래그 재정렬·새로고침 후 유지) 통과. 실기기 터치 드래그 감도 확인 대기 |
| R20W | 다이내믹 컴프레션을 이퀄라이저 화면에서 켜고 조절한다(EQ 프리셋과 독립). 웹 오디오 `DynamicsCompressorNode`에 맞게 매핑: 임계값 −60…0dB, 헤드룸 0.1…40dB(작을수록 강함), 메이크업 게인 −10…+30dB, 어택 0.001…0.2초, 릴리즈 0.01…1초(원본 3초에서 1초로 상한, 안내 문구 표시). 헤드룸은 비율(1:1…20:1)로 환산(`headroomToRatio`: 10dB→2:1, 5dB→3:1, 2dB→6:1, 0.5dB→20:1)하고, 메이크업 게인은 컴프레서 뒤 별도 `GainNode`로 적용한다. 원본의 확장(expander) 파라미터는 웹 사양에서 제외한다. “음성 강조” 프리셋은 컴프레션을 기본으로 켜고 다른 내장 프리셋은 끄며, 선택 후에도 사용자가 따로 켜고 끌 수 있다. | `src/audio/effectsMath.ts`(`CompressionSettings`, `COMPRESSION_RANGES`, `headroomToRatio`), `src/stores/effectsStore.ts`, `src/playback/engine.ts`(`applyEffects`), `src/ui/EqualizerSheet.tsx` | 구현 완료. 단위/UI/E2E 통과. 실제 청취 확인 대기 |
| R21W | 재생 화면에 현재 적용 효과를 한 줄로 표시한다. 오디오: `EQ: {프리셋 이름} · 컴프레션 켜짐/꺼짐`(저장 슬롯과 정확히 일치하는 사용자 설정이면 슬롯 이름). 동영상: `동영상 · 마스터 게인 {값} dB`. | `src/audio/effectsMath.ts`(`activePresetName`, `effectsStatusLine`), `src/ui/NowPlaying.tsx` | 구현 완료. 단위/UI/E2E 통과 |
| R22W | 밴드 게인을 조절한 설정을 이름 붙여 최대 3개 슬롯에 저장하고 불러오거나 삭제한다. 저장 흐름: “현재 설정 저장” → 슬롯 선택 시트(빈 슬롯 `빈 슬롯 N` / 사용 중 슬롯 이름) → 이름 입력 프롬프트(빈 이름이면 `프리셋 N`, 앞뒤 공백 제거, 최대 40자) → 저장. 저장 항목에는 밴드 게인·마스터 게인·컴프레션 사용 여부·컴프레션 설정이 포함된다. 불러온 설정은 “사용자 설정”으로 취급되며 현재 설정이 슬롯과 일치하면 체크 표시가 붙는다. 슬롯·삭제는 `localStorage`에 유지한다. | `src/audio/effectsMath.ts`(`SavedEqPreset`, `SAVED_PRESET_SLOTS = 3`, `findActiveSavedSlot`), `src/stores/effectsStore.ts`(`saveCurrentToSlot`, `loadSlot`, `deleteSlot`), `src/ui/EqualizerSheet.tsx` | 구현 완료. 단위/UI/E2E 통과 |
| R23W | 동영상 파일(mp4, m4v, mov)을 음악과 하나의 목록에 표시하고 재생한다. 목록·미니 플레이어에 film 뱃지, 재생 화면에는 아트워크 대신 `<video>`를 재생한다. 이전/다음·반복/랜덤·±30/10초 탐색·이어 재생·마지막 곡 자동 재개·즐겨찾기·제외가 음악과 동일하게 동작한다. 동영상에는 EQ 밴드·프리셋·컴프레션이 적용되지 않으며 마스터 게인만 적용한다(R29W). | `src/library/media.ts`, `src/library/scanner.ts`(`extractVideo`, 썸네일), `src/playback/engine.ts`(video 요소·videoChain), `src/ui/NowPlaying.tsx`, `src/ui/SongRow.tsx`, `src/ui/MiniPlayer.tsx` | 구현 완료. UI/E2E(실제 MP4 전체화면 흐름) 통과. iOS 실기기 재생/에어플레이 확인 대기 |
| R24W | 동영상 재생 화면의 “전체화면” 버튼으로 고정 오버레이 전체화면을 열고 닫는다(iOS Safari에 임의 요소 전체화면 API가 없어 재생 중인 `<video>` 요소를 오버레이로 옮겨 끊김 없이 재생). 컨트롤: 닫기, 재생/일시정지, 30초 뒤로/10초 앞으로, 탐색 슬라이더(0.1초 스텝), 속도 메뉴. 짧은 탭·버튼/슬라이더 조작·속도 변경·재생 상태 변경 시 컨트롤을 표시하고 자동 숨김 타이머를 초기화하며, 마지막 조작 후 3초 뒤 숨긴다(스크럽 중에는 숨기지 않음). 화면 방향은 유지한다. | `src/ui/VideoFullscreen.tsx`(`HOLD_MS = 250`, `AUTO_HIDE_MS = 3000`), `src/ui/NowPlaying.tsx`, `src/stores/uiStore.ts`, `src/App.tsx` | 구현 완료. UI/E2E(자동 숨김·탭·2배속·스크럽·닫기) 통과. 실기기 확인 대기 |
| R25W | 오디오·동영상 공용 재생 속도를 메뉴에서 0.5/0.75/1/1.25/1.5/1.75/2배 중 선택한다. 오디오는 `preservesPitch`(Safari `webkitPreservesPitch` 포함)로 피치를 유지하고 `playbackRate`로 배속한다. 재생 화면과 전체화면 양쪽에서 설정할 수 있으며 곡·미디어 종류가 바뀌어도 유지된다. 전체화면의 꾹-2배속(R26W)은 별도 동작이다. | `src/playback/queue.ts`(`PLAYBACK_RATES`, `clampRate`), `src/playback/engine.ts`(`setRate`, `applyRate`), `src/ui/NowPlaying.tsx`(`SpeedMenu`) | 구현 완료. 단위/UI/E2E 통과. 피치 유지 품질은 실기기 확인 대기 |
| R26W | 전체화면에서 화면을 0.25초 이상 계속 누르고 있으면 재생 중일 때만 2배속으로 재생하고 “2배속” 배지를 표시한다. 손을 떼면 선택한 속도로 복귀한다. 0.25초 미만의 짧은 탭은 2배속 대신 컨트롤 표시/타이머 초기화로 동작한다. 일시정지 중 또는 스크럽 중에는 꾹 누름이 무동작이며, 전체화면을 벗어나면 2배속과 스크럽 상태를 정리한다. | `src/ui/VideoFullscreen.tsx`(`handleGestureDown`, `handleGestureEnd`), `src/playback/engine.ts`(`beginTemporaryDoubleSpeed`, `endTemporaryDoubleSpeed`, `effectiveRate`) | 구현 완료. 단위/UI/E2E 통과 |
| R27W | 전체화면 탐색 슬라이더를 드래그하는 동안 해당 프레임을 실시간으로 표시한다. 드래그 시작 시 일시정지하고 `scrubVideoTo`로 위치를 갱신하며, 손을 떼면 드래그 전 상태로 복귀한다(재생 중이었다면 선택 속도로 재개). 전체화면에서 포인터 드래그가 아닌 조작(키보드 등)은 일반 탐색으로 동작한다. 일반 재생 화면 슬라이더는 릴리스 시 이동한다(R5W). | `src/ui/VideoFullscreen.tsx`, `src/ui/RangeSlider.tsx`, `src/playback/engine.ts`(`beginVideoScrubbing`, `scrubVideoTo`, `endVideoScrubbing`) | 구현 완료. UI/E2E 통과. 실기기 스크럽 부드러움 확인 대기 |
| R28W | 폴더별 스캔 결과를 IndexedDB(`webplayer`/`folder-cache`)에 캐시한다. 앱을 새로 열면 마지막 폴더의 캐시를 즉시 미리 보기로 표시하고(파일 접근 불가 상태, “이전에 보던 목록입니다…” 배너 + “폴더 다시 선택”), 캐시를 읽는 동안에는 “목록을 불러오는 중…” 로딩 상태를 보여 “재생 가능한 파일 없음” 안내가 잘못 깜빡이지 않게 한다. 같은 폴더를 다시 선택하면 파일 지문(상대 경로·크기·수정 시각)이 같은 항목은 메타데이터 추출을 생략한다. 다른 폴더를 선택하거나 “다시 스캔”(또는 강제 재스캔)을 실행하면 해당 폴더의 캐시와 목록을 지우고 지문 비교 없이 전체를 다시 스캔한다. 스캔 중에는 중복 스캔을 막고(진행률 표시), 무시된 선택에는 “이미 스캔 중” 안내를 띄운다. 초기화/새 선택으로 무효화된 진행 중 스캔 결과는 버린다. 지원 파일이 없거나 스캔이 실패하면 오류 배너를 띄운다. | `src/library/cache.ts`, `src/library/scanPlan.ts`, `src/library/scanner.ts`(동시 3개 추출), `src/library/libraryController.ts`(`initializeLibrary`, `processPickedFiles`, `rescanCurrent`, `clearFolderAccess`), `src/platform/fileRegistry.ts` | 구현 완료. 단위(가짜 IndexedDB)·UI·E2E(새로고침 후 캐시 미리보기·재선택·다시 스캔·초기화) 통과 |
| R29W | 마스터(전체) 게인을 감쇠 전용 −12…0dB 범위에서 1dB 스텝으로 조절한다(0dB가 원음, `-0` 표시 방지). 오디오는 마지막 마스터 게인 스테이지(`GainNode`), 동영상은 video 전용 마스터 `GainNode`로 선형 환산해 적용한다. 밴드·컴프레션과 독립적이며 내장 프리셋 선택 시에도 값이 유지되고, “Flat으로 초기화”는 밴드 0dB·컴프레션 끔·마스터 0dB로 되돌린다. “마스터 게인 0 dB로 초기화” 버튼도 제공한다. 값은 자동 저장되어 재시작 후에도 유지되고 사용자 프리셋(R22W)에 함께 저장·복원된다. 동영상 재생 화면에도 EQ 진입점을 노출하되 마스터 게인만 조절할 수 있고(EQ 밴드·프리셋·컴프레션 UI 숨김 + 안내 문구), 상태 줄에는 “동영상 · 마스터 게인”을 표시한다. | `src/audio/effectsMath.ts`(`MASTER_GAIN_MIN = -12`, `MASTER_GAIN_MAX = 0`, `clampMasterGain`, `dbToLinear`), `src/stores/effectsStore.ts`, `src/playback/engine.ts`(`applyEffects`, `master`/`videoChain.master`), `src/ui/EqualizerSheet.tsx`, `src/ui/NowPlaying.tsx` | 구현 완료. 단위/UI/E2E 통과. 실제 음량 체감은 실기기 확인 대기 |

### 2-1. UI 동작 세부 (원본 iOS 앱과 동일하게 유지한 부분)

- 목록 상단: 왼쪽 “정렬” 버튼, 가운데 “내 미디어” 제목, 오른쪽 “폴더 메뉴(···)” 버튼. 폴더가 있으면 그 아래 폴더 칩(폴더명)·항목 수·“즐겨찾기만” 칩.
- “편집” 버튼은 정렬 옵션이 “사용자화”이고 “즐겨찾기만”이 아닐 때만 보인다. 편집 모드에서는 “완료” 버튼, 안내 배너, 행 오른쪽 순서 변경 손잡이(`{제목} 순서 변경 손잡이`)가 보이고 더보기 버튼은 숨긴다.
- 폴더 메뉴: “최근 폴더”(현재 폴더는 “현재 목록 · 탭하면 다시 선택”, 나머지는 “탭하면 같은 폴더를 다시 선택”), “새 폴더 선택”, “파일 여러 개 선택”, “다시 스캔”, “제외한 항목 되돌리기 (N)”(제외 항목이 있을 때), “폴더 접근 초기화”.
- 행 더보기 메뉴: “재생”, (영상이면) 영상 표시, “목록에서 제외”. 제외 확인 대화상자 문구는 “브라우저는 기기에서 파일을 삭제할 수 없습니다…”로 시작하며 취소/제외 버튼이 있다.
- 재생 화면 상단 바: 왼쪽 속도 버튼(`재생 속도 1×` 형식), 오른쪽 이퀄라이저 버튼. 하단: −30초/이전/재생·일시정지/다음/+10초, 랜덤·반복·즐겨찾기·목록에서 제외. 재생 위치 슬라이더는 드래그 중 미리보기, 릴리스 시 반영.
- 이퀄라이저 시트: 내장 프리셋 라디오 목록 + “사용자 설정” 표시(현재 설정이 선택한 저장 슬롯과 일치하면 슬롯 이름·체크 표시), “현재 설정 저장”, 저장 슬롯 3개(빈 슬롯/불러오기/삭제), 밴드 슬라이더(값 라벨 dB), “컴프레션 사용” 체크박스와 5개 슬라이더, “릴리즈 타임” 도움말 “최대 1초까지 설정할 수 있습니다”, 마스터 게인 슬라이더, “마스터 게인 0 dB로 초기화”, “Flat으로 초기화”, “완료”. 동영상에서는 “동영상 재생에는 마스터 게인(감쇠)만 적용됩니다…” 안내와 마스터 게인만 표시한다.
- 전체화면 동영상: 상단 닫기·제목·속도 캡슐, 하단 탐색 슬라이더·시간 라벨·−30초/재생·일시정지/+10초. “2배속” 배지는 상단 중앙 캡슐.

## 3. 원본 iOS 사양과의 차이 및 범위 제외

### 3-1. 요구사항 대응표

| 원본 iOS | 웹 | 비고 |
|---|---|---|
| R1–R12 | R1W–R12W | 거의 동일. R10은 파일 삭제 → 목록에서 제외로 대체 |
| R13 (CarPlay) | 제외 | 해당 번호(R13W)는 PWA 요구사항으로 재사용 |
| R14–R29 | R14W–R29W | 번호 그대로 대응. 일부 웹 제약은 아래 3-2 |
| R30 (AirPlay) | 제외 | 웹 범위 밖 |

### 3-2. 웹 제약에 따른 편차

1. **iCloud Drive 직접 접근·다운로드 상태**: 브라우저는 iCloud Drive를 파일 시스템으로 접근할 수 없어 사용자가 OS 파일 선택기로 폴더/파일을 선택한다. iCloud 다운로드 상태 표시·트리거는 범위 밖이다.
2. **폴더 접근 유지**: iOS의 보안 스코프 북마크에 해당하는 기능이 없다. 폴더 접근은 세션마다 다시 선택해야 하며, 대신 캐시 미리보기·최근 폴더·재선택 시 지문 캐시·예약 재생(R15W)으로 마찰을 줄인다. 홈 화면 웹 앱은 Safari와 저장소가 분리된다.
3. **파일 삭제(R10)**: 브라우저가 기기 파일을 삭제할 수 없으므로 “목록에서 제외”(영구 저장, 되돌리기 가능)로 대체한다.
4. **백그라운드 재생·잠금 화면(R12)**: 음악은 Safari 16.4+의 Audio Session API(`navigator.audioSession.type = 'playback'`)로 Web Audio 체인까지 백그라운드 재생을 지원한다. iOS 18.4 미만 등 미지원 브라우저에서는 백그라운드 재생을 보장하지 않는다. 동영상은 WebKit 정책상 화면 잠금 시 일시정지되며, PWA 실행 방식·iOS 버전에 따라 동작이 달라질 수 있다. CarPlay는 범위 밖이다.
5. **AirPlay(R30)**: 라우트 피커·AVPlayer 전환·로컬 HTTP 서버가 필요한 iOS 전용 기능이므로 범위 밖이다. `<video>` 요소의 `x-webkit-airplay="allow"` 속성만 남겨 둔다.
6. **컴프레션 매핑(R20)**: Core Audio `DynamicsProcessor`의 7개 파라미터 중 확장 비율·확장 임계값은 Web Audio에 대응 기능이 없어 제외한다. 헤드룸은 `headroomToRatio` 휴리스틱으로 `DynamicsCompressorNode.ratio`에 매핑하고, 릴리즈 타임은 3초 → 1초로 상한을 둔다.
7. **재생 속도(R25)/전체화면(R24)**: `AVAudioUnitTimePitch`·`VideoPlayer`/네이티브 전체화면 대신 `HTMLMediaElement.playbackRate`(피치 유지 옵션)와 고정 오버레이 전체화면을 사용한다. 화면 방향은 제어하지 않는다.
8. **Chromium `showDirectoryPicker` 어댑터**: 1차 범위에서는 구현하지 않는다. Chromium에서도 `webkitdirectory`가 동작하므로 같은 선택기 경로를 사용한다.
9. **서비스 워커/오프라인**: 1차 범위에서 제외한다(최소 PWA만 제공).
10. **저장소**: `UserDefaults` → `localStorage`(Zustand persist, 키 `webplayer.library.v1` / `webplayer.effects.v1` / `webplayer.positions.v1`), `Caches` JSON → IndexedDB `webplayer`/`folder-cache`.

### 3-3. 1차 범위 제외 (원본과 동일하게 유지)

- iCloud 외 다른 클라우드 서비스 연동, 가사 표시, 여러 기기 간 재생 상태 동기화/공유 재생목록, CarPlay 전용 브라우징/Apple Watch 연동, 공간음향(보류).

## 4. 기술 스택 및 제약 조건

- **언어/UI**: TypeScript + React 19 (함수 컴포넌트, 훅), Zustand 5(persist 미들웨어), CSS(별도 프레임워크 없음).
- **빌드**: Vite 8, `base: './'`(GitHub Pages 하위 경로 대응). 산출물은 `dist/`.
- **메타데이터**: `music-metadata` 13 브라우저 빌드로 태그·포맷·내장 아트워크 추출. 오디오 길이는 태그에 없으면 `<audio>` 메타데이터로 보완. 동영상은 `<video>` 메타데이터 + 캔버스 썸네일(길이의 10%, 최대 1초 지점, 최대 480px).
- **오디오 파이프라인**: `<audio>` → `MediaElementAudioSourceNode` → 피킹 필터 10개 → `DynamicsCompressorNode` → 메이크업 `GainNode` → 마스터 `GainNode` → 출력. 동영상: `<video>` → 소스 → 마스터 `GainNode` → 출력. 사용자 제스처 전에는 `AudioContext`를 만들지 않고, `resume()` 실패는 무시한다. Web Audio를 만들 수 없으면 `<audio>`/`<video>`의 `volume`으로 마스터 게인을 대체 적용한다.
- **재생 엔진**: `<audio>`·`<video>` 요소 하나씩을 숨김 컨테이너(`#media-holder`)에 두고, 동영상 전체화면/재생 화면은 같은 `<video>` 요소를 호스트 컨테이너로 옮겨 쓴다. 큐·순서·탐색 규칙은 `src/playback/queue.ts`의 순수 함수로 분리.
- **스캔/캐시**: 파일 지문 = `size:lastModified`, 폴더 키별 IndexedDB 레코드(항목+아트워크 바이트). 추출 동시성 3, 메타데이터 타임아웃 8초. 스캔 토큰으로 무효화된 결과를 폐기.
- **파일 선택**: 숨김 `<input type="file">`을 만들어 클릭(change·cancel 이벤트로 완료). Safari/iOS 제스처 연속성을 위해 DOM에 부착.
- **테스트**: Vitest 5(node 환경 기본 + `jsdom` UI 테스트, `fake-indexeddb`), Playwright(WebKit iPhone 15 + Desktop Chrome), E2E 픽스처는 `scripts/generate-fixtures.mjs`가 ffmpeg로 생성(gitignore).
- **배포**: GitHub Actions(`.github/workflows/deploy.yml`) — `npm ci` → `npm run check` → `npm run build` → Pages 아티팩트 업로드/배포. 비공개 저장소의 GitHub Pages는 유료 플랜 필요.

## 5. 모듈 분해표

| 모듈 | 책임 | 인터페이스(주요 export) | 의존성 | 검증 | 상태 |
|---|---|---|---|---|---|
| 플랫폼/파일 선택 | 폴더·개별 파일 선택기, 현재 세션 File 레지스트리 | `pickFolderFiles`, `pickIndividualFiles`, `replaceRegistry`, `getRegisteredFile`, `clearRegistry` | 없음 | Vitest(`libraryController`)·E2E 파일 선택 | 구현 완료 |
| 미디어 스캔/캐시 | 지원 형식 판별, 지문·경로 정규화, 메타데이터/아트워크/썸네일 추출, 지문 캐시 계획, IndexedDB 폴더 캐시 | `describeFiles`, `scanFolder`, `planScan`, `getFolderCache`, `saveFolderCache`, `clearFolderCache`, `mediaKindFor`, `folderKeyFor` | `music-metadata` | 단위/통합(가짜 IDB)/E2E | 구현 완료 |
| 라이브러리 컨트롤러 | 초기화(캐시 미리보기·재개 예약), 폴더/파일 가져오기, 동일 폴더 지문 캐시, 강제 재스캔, 예약 재생, 제외/복원, 접근 초기화, 표시 목록 계산 | `initializeLibrary`, `openFolderPicker`, `openIndividualFilesPicker`, `playItemFromLibrary`, `rescanCurrent`, `excludeItem`, `restoreExcluded`, `clearFolderAccess` | 스캔/캐시, 스토어, 재생 엔진 | 통합 테스트 26개·E2E | 구현 완료 |
| 정렬/표시 | 이름·크기·수정일·사용자화 정렬, 사용자 순서 병합/이동, 즐겨찾기/제외 필터 적용 표시 목록 | `sortItems`, `mergeCustomOrder`, `moveInOrder`, `computeDisplayedItems` | 없음 | 단위 테스트 | 구현 완료 |
| 재생 엔진 | 큐/순서/반복/랜덤, 이어 재생·마지막 곡 재개, 탐색, 속도·임시 2배속, 동영상 스크럽·호스팅, Web Audio 이펙트 체인, Media Session | `playbackEngine`(`playQueue`, `togglePlayPause`, `next`, `previous`, `seekBy`, `seekTo`, `setRate`, `beginTemporaryDoubleSpeed`, `endTemporaryDoubleSpeed`, `beginVideoScrubbing`, `scrubVideoTo`, `endVideoScrubbing`, `attachVideo`, `detachVideo`, `syncLibrary`, `stop`) | 요소, `AudioContext`, 스토어 | 단위(순수 규칙), UI 모의 테스트, E2E 실제 재생 | 구현 완료 |
| 이펙트 수학/스토어 | 10밴드 프리셋·사용자 프리셋 3슬롯, 컴프레션 범위/환산, 마스터 게인, 영속화·정규화 | `useEffectsStore`, `PRESET_GAINS`, `DEFAULT_COMPRESSION`, `headroomToRatio`, `sanitizeEffectsData`, `effectsStatusLine` | 없음 | 단위 34개 | 구현 완료 |
| 라이브러리/위치 스토어 | 즐겨찾기·제외·사용자 순서·정렬·최근 폴더·폴더 상태, 곡별 위치·마지막 곡, UI 오버레이 상태 | `useLibraryStore`, `usePositionsStore`, `useUiStore`, `usePlaybackStore` | `localStorage` | 단위 테스트 | 구현 완료 |
| UI | 라이브러리 화면·시트·행, 미니 플레이어, 재생 화면·속도 메뉴, 이퀄라이저 시트, 동영상 전체화면, 공통 시트/슬라이더/아이콘/아트워크 | `App`, `LibraryScreen`, `NowPlaying`, `EqualizerSheet`, `VideoFullscreen`, `MiniPlayer`, `Sheet`, `RangeSlider`, `SongRow` | 스토어, 컨트롤러, 엔진 | jsdom UI 테스트 58개, E2E 10개×2 브라우저 | 구현 완료 |

**개발/검증 순서**: 스캐폴드·PWA 자산 → 이펙트 수학/스토어 → 라이브러리(스캔·캐시·컨트롤러) → 재생 엔진 → UI 컴포넌트 → UI 테스트 → Playwright E2E → 문서/배포.

## 6. 검증

- **단일 검증 명령**: `npm run check` = `tsc --noEmit` + `vitest run`.
- **현재 결과(2026-12-30)**:
  - Vitest: 18개 파일, 212개 테스트 통과 — 단위(큐, 이펙트 수학·스토어, 포맷, 라이브러리 순수 로직, 캐시, 아트워크, 스캐너, 스토어, 라이브러리 컨트롤러, 오디오 세션) + jsdom UI(공통 시트/슬라이더, LibraryScreen, NowPlaying, EqualizerSheet, VideoFullscreen, App 셸, 엔진 오디오 세션).
  - Playwright E2E: 10개 시나리오 × WebKit(iPhone 15)·Chromium = 20개 통과 — 폴더/개별 파일 선택, 메타데이터·정렬·즐겨찾기·편집 모드·드래그 재정렬, 빈 폴더 처리, 실제 WAV 재생·재생 화면·탐색·속도·토글, 이퀄라이저(프리셋·컴프레션·마스터 게인·저장/불러오기/삭제·Flat 초기화), 폴더 전환·최근 폴더·다시 스캔·제외/복원·접근 초기화, 캐시 미리보기·재선택 후 재생/마지막 곡 재개, 이펙트 영속화, 동영상 전체화면(자동 숨김·탭·꾹 2배속·스크럽·닫기).
  - `npm run build`: 통과(`dist/` 생성, 상대 경로 에셋).
- **E2E 재현**: `npm install` → `npx playwright install chromium webkit` → `npm run fixtures`(ffmpeg 필요) → `npm run test:e2e`.
- **실기기 확인 대기**: 실제 iPhone/iPad의 Safari 및 홈 화면 웹 앱에서 (1) iCloud Drive 폴더 선택기와 대용량 폴더 스캔, (2) 파일 크기·앨범 아트가 다양한 실제 미디어의 메타데이터, (3) 백그라운드/잠금 화면 Media Session 제어, (4) 동영상 A/V 동기화·전체화면·꾹 2배속·스크럽 감도, (5) 이퀄라이저·컴프레션·마스터 게인의 실제 청취 음질, (6) 홈 화면 웹 앱의 저장소 분리로 인한 재선택 흐름.
- **알려진 제약**: 헤드리스 브라우저 자동 재생 정책 때문에 E2E는 재생이 차단되면 “재생” 버튼을 다시 누르는 흐름을 포함한다. WebKit의 합성 마우스 이벤트는 `input[type=range]` 드래그 이동을 반영하지 않아 E2E는 목표 지점을 직접 누르는 방식으로 스크럽을 검증한다(앱 자체의 터치 드래그는 UI 테스트의 포인터 이벤트로 검증).

## 7. 변경 이력

| 날짜 | 변경 내용 | 사유 |
|---|---|---|
| 2026-08-20 ~ 2026-12-19 | (원본 iOS 사양 이력) iCloudMusic 요구사항 R1–R30 수립·구현·실기기 확인 | 원본 iOS 앱 개발 |
| 2026-12-30 | **웹 포팅 사양(R1W–R29W) 최초 작성.** 원본 Requirement.md를 웹 단일 진실 원천으로 재작성하고, 요구사항별 구현 위치·검증 상태, 원본과의 차이(폴더 재선택 필수, 제외로 대체, 컴프레션 Web Audio 매핑·릴리즈 1초 상한, 고정 오버레이 전체화면, Media Session 최선 노력, PWA/서비스 워커 없음, 범위 제외: CarPlay·AirPlay·iCloud 다운로드 상태·Chromium `showDirectoryPicker`)를 명시 | iOS 앱을 iOS Safari 우선 웹 앱으로 이식, GitHub Pages 배포 목표 |
| 2026-12-30 | 구현 확정: ID = NFC 정규화 상대 경로, 개별 파일 버킷 `__files__`(“선택한 파일”), 폴더 키 = 최상위 폴더명. 최근 폴더 5개, 제외 ID·즐겨찾기·사용자 순서·정렬·위치·이펙트는 `localStorage`, 폴더 캐시는 IndexedDB. | 모듈 구현 시 확정 |
| 2026-12-30 | 재생 의미 확정: 3초 규칙(이전 버튼), 저장 위치 3초 초과 시에만 이어 재생, 길이−1초 상한, 자연 종료 곡은 위치 삭제 후 다음 곡 0초 시작. 자연 종료는 0초부터, 수동 이동은 저장 위치에서 재생. | 원본 동작을 웹에서 재현 |
| 2026-12-30 | R28W 재선택 의미 확정: 같은 폴더 재선택은 지문 캐시로 스캔, 다른 폴더 선택·다시 스캔은 캐시·목록을 지우고 전체 재스캔. 스캔 시작 시 새 폴더 키를 즉시 반영하고, 진행 중 스캔은 토큰으로 무효화. 캐시 미리보기에서 행 탭/마지막 곡은 폴더 재선택 후 예약 재생. | 브라우저 세션 간 폴더 접근 불가 보완 |
| 2026-12-30 | 마스터 게인 −12…0dB(1dB 스텝, −0 정규화), Flat 초기화는 마스터 0dB·컴프레션 끔 포함, “음성 강조” 선택 시 컴프레션 기본 켜짐(다른 내장 프리셋은 끔, 이후 수동 토글 가능). 저장 프리셋 3슬롯에 마스터 게인·컴프레션 포함, 빈 이름은 `프리셋 N`. | 원본 R17/R20/R22/R29 동작 유지 |
| 2026-12-30 | 테스트 체계 확정: Vitest 199개(단위 141 + UI 58)와 Playwright 10개×2 브라우저. E2E 픽스처는 ffmpeg로 생성하는 `e2e/fixtures`(gitignore). | 자동 검증 |
| 2026-12-30 | 배포 파이프라인 추가: `.github/workflows/deploy.yml`(check → build → Pages 배포), README 작성. 비공개 저장소 Pages 유료 플랜 주의. | GitHub Pages 배포 목표 |
| 2026-12-30 | 코드 감사 후 수정: (1) 캐시 초기화 중 로딩 상태(`hydrating`)로 빈 폴더 안내 플래시 제거, (2) 스캔 중 무시되는 폴더/파일 선택·다시 스캔에 안내 배지, (3) ±30/±10초 탐색을 길이 0.05초 앞에서 제한해 WebKit에서 끝 탐색 시 곡 건너뛰기 방지, (4) 폴더 전환·제외·초기화 시 이전 아트워크 Blob URL 해제, (5) 전체화면 일시정지 중 꾹 누름은 손을 뗄 때도 무동작(R26W), (6) `mergeCustomOrder` 중복 ID 제거, 초기화 중 스캔 시작 시 캐시 미리보기 무시. Vitest 204개·E2E 20개 통과. | 버그 감사 결과 반영 |
| 2026-12-30 | 백그라운드 재생 보강(R12W): 엔진 초기화 시 `navigator.audioSession.type = 'playback'` 설정(Web Audio가 잠금 화면·백그라운드에서 계속 재생, 무음 스위치에서도 출력), `resumeContext`가 `suspended`뿐 아니라 `interrupted` 상태도 재개하도록 변경, 포그라운드 복귀(`visibilitychange`) 시 재생 중이면 컨텍스트 재개 재시도. 동영상은 WebKit 정책상 잠금 시 일시정지됨을 명시. Vitest 212개 통과. 실기기 확인 대기. | 아이폰 화면 잠금 상태 백그라운드 재생 요구 |
| 2026-12-31 | 외부 앱 오디오 전환 후 재생 불가 수정(R12W): 다른 앱(YouTube 등)이 오디오 세션을 가져간 뒤 돌아오면 AudioContext가 `running`으로 남은 채 출력이 끊길 수 있어, 일시정지 상태로 백그라운드에 다녀온 경우·`statechange`의 `interrupted`·재생 중 컨텍스트 clock 정지(2틱)를 재연결 필요로 표시하고, 다음 재생 전에 `enableBackgroundAudio()` 재적용 후 `suspend()` → `resume()`을 수행한다. `interrupted`/`suspended`는 `resume()`만 호출하고, 포그라운드 복귀 시 재생 의도가 있으면 같은 준비 로직을 실행한다. Vitest 219개 통과. | “음악 정지 → YouTube 재생 → webPlayer 복귀 후 재생 안 됨(앱 완전 종료 후에만 복구)” 리포트 |
| 2026-12-31 | 버전 1.0 표시: `package.json` 버전을 `1.0.0`으로 올리고 Vite define(`__APP_VERSION__`)으로 빌드 시 주입, 시작 화면 하단과 폴더 메뉴 하단에 `버전 1.0`(폴더 메뉴는 `내 미디어 · 버전 1.0`) 표시. Vitest 219개 통과. | 버전 정보 1.0 요구 |
