import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import {
  EMPTY_DIR,
  MUSIC_DIR,
  MUSIC_TITLES,
  OTHER_DIR,
  chooseFolder,
  ensurePlaying,
  expectMusicLibraryLoaded,
  folderDialog,
  loadMusicFolder,
  miniPlayer,
  nudgeSlider,
  nowPlayingDialog,
  openFolderMenu,
  openNowPlaying,
  pauseIfPlaying,
  pickFolderFromEmptyState,
  pickFolderFromMenu,
  pickRecentFolder,
  playRow,
  rowFor,
  rows,
} from './helpers';

test.describe('library', () => {
  test('picks a folder, lists metadata, sorts, filters favorites and toggles custom-order editing', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: '내 미디어' })).toBeVisible();
    await expect(page.getByText('폴더를 선택해 주세요')).toBeVisible();
    await expect(page.getByRole('button', { name: '정렬' })).toBeVisible();
    await expect(page.getByRole('button', { name: '폴더 메뉴' })).toBeVisible();

    await pickFolderFromEmptyState(page);
    await expectMusicLibraryLoaded(page);

    // Sorted by name (numeric-aware): all five titles in order, unsupported files ignored.
    const titles = await rows(page).locator('.row-title').allTextContents();
    expect(titles).toEqual([...MUSIC_TITLES]);
    await expect(rowFor(page, '01 - Sine A').getByText('Test Artist')).toBeVisible();
    await expect(rowFor(page, '03 - Longer Track').getByText('Second Artist')).toBeVisible();
    await expect(rowFor(page, '05 - Test Clip').locator('.row-kind')).toBeVisible(); // video badge

    // Recent folder recorded and marked current in the ··· menu.
    let dialog = await openFolderMenu(page);
    const currentRecent = dialog.getByRole('button', { name: /Music/ });
    await expect(currentRecent).toContainText('현재 목록 · 탭하면 다시 선택');
    await expect(dialog.getByRole('button', { name: /새 폴더 선택/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /다시 스캔/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /폴더 접근 초기화/ })).toBeVisible();
    await dialog.getByRole('button', { name: '닫기' }).click();

    // Sort by file size: the 4-second WAV is the largest file.
    await page.getByRole('button', { name: '정렬' }).click();
    const sortDialog = page.getByRole('dialog', { name: '정렬' });
    const sortOptions = sortDialog.getByRole('menuitemradio');
    await expect(sortOptions).toHaveCount(4);
    await expect(sortDialog.getByRole('menuitemradio', { name: /이름순/ })).toHaveAttribute('aria-checked', 'true');
    await sortDialog.getByRole('menuitemradio', { name: /파일 크기순/ }).click();
    await expect(sortDialog).toHaveCount(0);
    await expect(rows(page).locator('.row-title').first()).toHaveText('03 - Longer Track');

    // Favorites filter: star Sine B, filter to it, then clear.
    const sineB = rowFor(page, '02 - Sine B');
    await sineB.getByRole('button', { name: '즐겨찾기', exact: true }).click();
    await expect(sineB.getByRole('button', { name: '즐겨찾기 해제', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '즐겨찾기만' }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).locator('.row-title')).toHaveText(['02 - Sine B']);
    await page.getByRole('button', { name: '즐겨찾기만' }).click();
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length);

    // Custom order: 편집 appears only for 사용자화, shows drag handles, and 완료 leaves the mode.
    await expect(page.getByRole('button', { name: '편집' })).toHaveCount(0);
    await page.getByRole('button', { name: '정렬' }).click();
    await page.getByRole('dialog', { name: '정렬' }).getByRole('menuitemradio', { name: /사용자화/ }).click();
    await expect(page.getByRole('button', { name: '편집' })).toBeVisible();

    await page.getByRole('button', { name: '편집' }).click();
    await expect(page.getByRole('button', { name: '완료' })).toBeVisible();
    await expect(page.getByRole('button', { name: '01 - Sine A 순서 변경 손잡이' })).toBeVisible();
    await expect(page.getByText(/오른쪽 손잡이를 위아래로 드래그해 순서를 바꾸세요/)).toBeVisible();
    await expect(page.getByRole('button', { name: '01 - Sine A 더보기' })).toHaveCount(0);
    await page.getByRole('button', { name: '완료' }).click();
    await expect(page.getByRole('button', { name: '편집' })).toBeVisible();
    await expect(page.getByRole('button', { name: '완료' })).toHaveCount(0);
  });

  test('reorders items by dragging the handle in custom order and keeps the order after reload', async ({ page }) => {
    await loadMusicFolder(page);
    await page.getByRole('button', { name: '정렬' }).click();
    await page.getByRole('dialog', { name: '정렬' }).getByRole('menuitemradio', { name: /사용자화/ }).click();
    await page.getByRole('button', { name: '편집' }).click();
    await expect(page.getByRole('button', { name: '05 - Test Clip 순서 변경 손잡이' })).toBeVisible();

    const handle = page.getByRole('button', { name: '05 - Test Clip 순서 변경 손잡이' });
    const firstRow = rowFor(page, '01 - Sine A');
    const from = (await handle.boundingBox())!;
    const to = (await firstRow.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, to.y + 3, { steps: 8 });
    await expect(rows(page).locator('.row-title').first()).toHaveText('05 - Test Clip');
    await page.mouse.up();
    await page.getByRole('button', { name: '완료' }).click();

    // Committed custom order survives a reload (from the cached preview).
    await expect(rows(page).locator('.row-title').first()).toHaveText('05 - Test Clip');
    await page.reload();
    await expect(page.getByText('이전에 보던 목록입니다.')).toBeVisible({ timeout: 15_000 });
    await expect(rows(page).locator('.row-title').first()).toHaveText('05 - Test Clip');
    await expect(rows(page).locator('.row-title')).toHaveText([
      '05 - Test Clip',
      '01 - Sine A',
      '02 - Sine B',
      '03 - Longer Track',
      '04 - Nested',
    ]);
    await expect(page.getByRole('button', { name: '편집' })).toBeVisible();
  });

  test('rejects an empty folder and keeps the picker usable', async ({ page }) => {
    await page.goto('/');
    await pickFolderFromEmptyState(page, EMPTY_DIR);
    await expect(page.getByRole('alert')).toContainText('지원하는 미디어 파일이 없습니다');
    await expect(page.getByText('폴더를 선택해 주세요')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);

    // Recover by picking a valid folder.
    await pickFolderFromEmptyState(page, MUSIC_DIR);
    await expectMusicLibraryLoaded(page);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('individual files', () => {
  test('picks multiple files into the 선택한 파일 bucket and ignores unsupported files', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('폴더를 선택해 주세요')).toBeVisible();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: '파일 여러 개 선택' }).click(),
    ]);
    await chooser.setFiles([
      join(MUSIC_DIR, '01 - Sine A.wav'),
      join(MUSIC_DIR, '03 - Longer Track.wav'),
      join(MUSIC_DIR, 'notes.txt'),
    ]);
    await expect(rows(page)).toHaveCount(2, { timeout: 20_000 });
    await expect(page.locator('.folder-chip-name')).toHaveText('선택한 파일');
    await expect(page.locator('.subbar-count')).toHaveText('2개');
    await expect(rows(page).locator('.row-title')).toHaveText(['01 - Sine A', '03 - Longer Track']);
    await expect(rowFor(page, '01 - Sine A').getByText('Test Artist')).toBeVisible();
  });
});

test.describe('playback & now playing', () => {
  test('plays a real WAV, opens now playing, and exercises transport, seek and speed', async ({ page }) => {
    await loadMusicFolder(page);

    await playRow(page, '02 - Sine B');
    const mini = miniPlayer(page);
    await expect(mini).toBeVisible();
    await ensurePlaying(mini);
    await expect(mini).toContainText('02 - Sine B');
    await expect(mini).toContainText('Test Artist');
    await expect(rowFor(page, '02 - Sine B').locator('.row-main')).toHaveAttribute(
      'aria-current',
      'true',
    );

    const dialog = await openNowPlaying(page);
    await expect(dialog.getByRole('heading', { name: '02 - Sine B' })).toBeVisible();
    await expect(dialog.getByText('Test Artist')).toBeVisible();
    await expect(dialog.getByText(/44\.1 kHz · 모노 · 16-bit/)).toBeVisible();
    await expect(dialog.getByText('EQ: Flat · 컴프레션 꺼짐')).toBeVisible();

    // Play/pause toggles the transport button.
    await ensurePlaying(dialog);
    await dialog.getByRole('button', { name: '일시정지', exact: true }).click();
    await expect(dialog.getByRole('button', { name: '재생', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: '재생', exact: true }).click();
    await expect(dialog.getByRole('button', { name: '일시정지', exact: true })).toBeVisible();

    // Next → 03 - Longer Track (queue follows the displayed name order); previous (<3 s) goes back.
    await dialog.getByRole('button', { name: '다음 항목' }).click();
    await expect(dialog.getByRole('heading', { name: '03 - Longer Track' })).toBeVisible();
    await expect(dialog.getByText('Second Artist')).toBeVisible();

    await dialog.getByRole('button', { name: '이전 항목' }).click();
    await expect(dialog.getByRole('heading', { name: '02 - Sine B' })).toBeVisible();

    // Next again, let it play, then pause so the seek/speed checks run on a frozen item.
    await dialog.getByRole('button', { name: '다음 항목' }).click();
    await expect(dialog.getByRole('heading', { name: '03 - Longer Track' })).toBeVisible();
    await ensurePlaying(dialog);
    await dialog.getByRole('button', { name: '일시정지', exact: true }).click();
    await expect(dialog.getByRole('button', { name: '재생', exact: true })).toBeVisible();
    const seek = dialog.getByRole('slider', { name: '재생 위치' });
    await nudgeSlider(seek, 'Home');
    await expect(dialog.getByText('0:00').first()).toBeVisible();
    // step is 0.1 s: 30 × ArrowRight lands exactly on 3.0 s. (End would seek to
    // the duration, which fires `ended` in WebKit and advances the queue.)
    await nudgeSlider(seek, 'ArrowRight', 30);
    await expect(dialog.getByText('0:03').first()).toBeVisible();

    // Speed menu: seven choices, current checked, applies 1.25×.
    await dialog.getByRole('button', { name: '재생 속도 1×' }).click();
    const speedDialog = page.getByRole('dialog', { name: '재생 속도' });
    await expect(speedDialog.getByRole('menuitemradio')).toHaveCount(7);
    await expect(speedDialog.getByRole('menuitemradio', { name: '1×' })).toHaveAttribute('aria-checked', 'true');
    await speedDialog.getByRole('menuitemradio', { name: '1.25×' }).click();
    await expect(speedDialog).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: '재생 속도 1.25×' })).toBeVisible();

    // Secondary toggles: shuffle, repeat cycle, favorite.
    await dialog.getByRole('button', { name: '랜덤 재생: 꺼짐' }).click();
    await expect(dialog.getByRole('button', { name: '랜덤 재생: 켜짐' })).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: '반복 모드: 반복 꺼짐' }).click();
    await expect(dialog.getByRole('button', { name: '반복 모드: 전체 반복' })).toBeVisible();
    await dialog.getByRole('button', { name: '반복 모드: 전체 반복' }).click();
    await expect(dialog.getByRole('button', { name: '반복 모드: 한 곡 반복' })).toBeVisible();
    await dialog.getByRole('button', { name: '즐겨찾기', exact: true }).click();
    await expect(dialog.getByRole('button', { name: '즐겨찾기 해제', exact: true })).toBeVisible();

    // Close now playing: the mini player stays.
    await dialog.getByRole('button', { name: '재생 화면 닫기' }).click();
    await expect(nowPlayingDialog(page)).toHaveCount(0);
    await expect(mini).toBeVisible();
  });

  test('equalizer sheet: preset, band slider, compression, master gain, saved slot and Flat reset', async ({ page }) => {
    await loadMusicFolder(page);
    await playRow(page, '01 - Sine A');
    await expect(miniPlayer(page)).toBeVisible();
    const nowPlaying = await openNowPlaying(page);
    await ensurePlaying(nowPlaying);

    await nowPlaying.getByRole('button', { name: '이퀄라이저' }).click();
    const eq = page.getByRole('dialog', { name: '이퀄라이저' });
    await expect(eq).toBeVisible();

    // Built-in presets and the initial Flat state.
    const presets = eq.getByRole('radiogroup', { name: 'EQ 프리셋' });
    await expect(presets.getByRole('radio')).toHaveCount(4);
    await expect(presets.getByRole('radio', { name: 'Flat' })).toHaveAttribute('aria-checked', 'true');
    await expect(eq.getByRole('button', { name: 'Flat으로 초기화' })).toBeVisible();
    await expect(eq.getByRole('button', { name: '마스터 게인 0 dB로 초기화' })).toBeVisible();

    // Band slider → 사용자 설정 with checkmark.
    const lowBand = eq.getByRole('slider', { name: '32Hz 게인' });
    await nudgeSlider(lowBand, 'ArrowRight', 4);
    await expect(lowBand).toHaveValue('4');
    await expect(eq.getByText('사용자 설정')).toBeVisible();
    await expect(presets.getByRole('radio', { name: 'Flat' })).toHaveAttribute('aria-checked', 'false');

    // Compression toggle exposes the five Web Audio–mapped sliders; release max is 1 s.
    const compression = eq.getByRole('checkbox', { name: '컴프레션 사용' });
    await expect(compression).not.toBeChecked();
    await compression.check();
    await expect(compression).toBeChecked();
    await expect(eq.getByText(/최대 1초까지 설정할 수 있습니다/)).toBeVisible();
    const threshold = eq.getByRole('slider', { name: '임계값 (Threshold) 슬라이더' });
    await nudgeSlider(threshold, 'Home');
    await expect(threshold).toHaveValue('-60');
    await expect(eq.getByRole('slider', { name: '릴리즈 타임 슬라이더' })).toHaveAttribute('max', '1');

    // Master gain: attenuation only, 1 dB steps, 0 dB reset.
    const master = eq.getByRole('slider', { name: '마스터 게인' });
    await nudgeSlider(master, 'ArrowLeft', 3);
    await expect(master).toHaveValue('-3');
    await expect(master).toHaveAttribute('aria-valuetext', '-3 dB');

    // Save current settings to slot 1 with a typed name.
    await eq.getByRole('button', { name: '현재 설정 저장' }).click();
    const picker = page.getByRole('dialog', { name: '저장할 슬롯 선택' });
    await expect(picker.getByRole('button', { name: /슬롯 1 \(비어 있음\)/ })).toBeVisible();
    await expect(picker.getByRole('button', { name: /슬롯 2 \(비어 있음\)/ })).toBeVisible();
    await expect(picker.getByRole('button', { name: /슬롯 3 \(비어 있음\)/ })).toBeVisible();
    await picker.getByRole('button', { name: /슬롯 1 \(비어 있음\)/ }).click();
    await expect(picker).toHaveCount(0);
    const prompt = page.getByRole('dialog', { name: '프리셋 이름' });
    await prompt.getByRole('textbox', { name: '프리셋 이름' }).fill('버스 모드');
    await prompt.getByRole('button', { name: '저장', exact: true }).click();
    await expect(prompt).toHaveCount(0);
    const savedSlot = eq.getByRole('button', { name: '버스 모드 불러오기' });
    await expect(savedSlot).toBeVisible();
    await expect(savedSlot).toHaveAttribute('aria-pressed', 'true');

    // Flat reset clears bands, compression and master gain and removes the slot checkmark.
    await eq.getByRole('button', { name: 'Flat으로 초기화' }).click();
    await expect(lowBand).toHaveValue('0');
    await expect(compression).not.toBeChecked();
    await expect(master).toHaveValue('0');
    await expect(presets.getByRole('radio', { name: 'Flat' })).toHaveAttribute('aria-checked', 'true');
    await expect(savedSlot).toHaveAttribute('aria-pressed', 'false');
    await expect(eq.getByText('사용자 설정')).toHaveCount(0);

    // Loading the saved slot restores bands, compression (threshold −60) and master gain.
    await savedSlot.click();
    await expect(savedSlot).toHaveAttribute('aria-pressed', 'true');
    await expect(lowBand).toHaveValue('4');
    await expect(compression).toBeChecked();
    await expect(eq.getByRole('slider', { name: '임계값 (Threshold) 슬라이더' })).toHaveValue('-60');
    await expect(master).toHaveValue('-3');

    // Master-only reset leaves the EQ and compression alone.
    await eq.getByRole('button', { name: '마스터 게인 0 dB로 초기화' }).click();
    await expect(master).toHaveValue('0');
    await expect(lowBand).toHaveValue('4');
    await expect(compression).toBeChecked();

    // Deleting the saved slot.
    await eq.getByRole('button', { name: '버스 모드 삭제' }).click();
    await expect(eq.getByText('빈 슬롯 1')).toBeVisible();
    await expect(eq.getByRole('button', { name: '버스 모드 불러오기' })).toHaveCount(0);

    // Blank name → 프리셋 2 fallback.
    await eq.getByRole('button', { name: '현재 설정 저장' }).click();
    await page.getByRole('dialog', { name: '저장할 슬롯 선택' }).getByRole('button', { name: /슬롯 2 \(비어 있음\)/ }).click();
    await page.getByRole('dialog', { name: '프리셋 이름' }).getByRole('button', { name: '저장', exact: true }).click();
    await expect(eq.getByRole('button', { name: '프리셋 2 불러오기' })).toBeVisible();

    await eq.getByRole('button', { name: '완료' }).click();
    await expect(eq).toHaveCount(0);
    await expect(nowPlaying).toBeVisible();
  });
});

test.describe('folders, exclusions & persistence', () => {
  test('switches folders via recents, rescans, excludes/restores and clears folder access', async ({ page }) => {
    await loadMusicFolder(page);

    // Switch to another folder: the list is replaced and recents remember both.
    await pickFolderFromMenu(page, OTHER_DIR);
    await expect(rows(page)).toHaveCount(1, { timeout: 20_000 });
    await expect(page.locator('.folder-chip-name')).toHaveText('Other');
    await expect(rows(page).locator('.row-title')).toHaveText(['06 - Other Folder']);

    let dialog = await openFolderMenu(page);
    await expect(dialog.getByRole('button', { name: /Other/ })).toContainText('현재 목록 · 탭하면 다시 선택');
    const musicRecent = dialog.getByRole('button', { name: /Music/ });
    await expect(musicRecent).toContainText('탭하면 같은 폴더를 다시 선택');
    // Recent folders are newest first: Other, then Music.
    const recentNames = await dialog.locator('.menu-section').first().locator('.menu-row-title').allTextContents();
    expect(recentNames).toEqual(['Other', 'Music']);
    await dialog.getByRole('button', { name: '닫기' }).click();

    // Back to Music via the recent list (opens the picker with a hint, then scans).
    await pickRecentFolder(page, 'Music', MUSIC_DIR);
    await expectMusicLibraryLoaded(page);

    // Re-pick the same folder (fingerprint-cache path) keeps all rows.
    await pickRecentFolder(page, 'Music', MUSIC_DIR);
    await expectMusicLibraryLoaded(page);
    await expect(page.getByRole('button', { name: '폴더 접근 초기화' })).toHaveCount(0);

    // 다시 스캔: list is refreshed without losing anything.
    dialog = await openFolderMenu(page);
    await dialog.getByRole('button', { name: /다시 스캔/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length, { timeout: 20_000 });
    await expect
      .poll(async () => page.getByText(/스캔 중…|목록 업데이트 중…/).count(), { timeout: 20_000 })
      .toBe(0);

    // Exclude an item: confirmation first, then hidden from the list and cached preview.
    await rowFor(page, '02 - Sine B').getByRole('button', { name: '02 - Sine B 더보기' }).click();
    const itemMenu = page.getByRole('dialog', { name: '02 - Sine B' });
    await itemMenu.getByRole('button', { name: /목록에서 제외/ }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm).toContainText('브라우저는 기기에서 파일을 삭제할 수 없습니다');
    await confirm.getByRole('button', { name: '취소' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length);

    await rowFor(page, '02 - Sine B').getByRole('button', { name: '02 - Sine B 더보기' }).click();
    await page.getByRole('dialog', { name: '02 - Sine B' }).getByRole('button', { name: /목록에서 제외/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: '제외', exact: true }).click();
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length - 1);
    await expect(rowFor(page, '02 - Sine B')).toHaveCount(0);
    await expect(page.locator('.subbar-count')).toHaveText(`${MUSIC_TITLES.length - 1}개`);

    dialog = await openFolderMenu(page);
    await dialog.getByRole('button', { name: /제외한 항목 되돌리기 \(1\)/ }).click();
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length, { timeout: 20_000 });
    await expect(rowFor(page, '02 - Sine B')).toHaveCount(1);

    // Reload: excluded state is persisted, so exclude again and verify across a reload.
    await rowFor(page, '04 - Nested').getByRole('button', { name: '04 - Nested 더보기' }).click();
    await page.getByRole('dialog', { name: '04 - Nested' }).getByRole('button', { name: /목록에서 제외/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: '제외', exact: true }).click();
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length - 1);

    await page.reload();
    // Fresh session: cached preview of the last folder appears, still excluding the item.
    await expect(page.getByText('이전에 보던 목록입니다.')).toBeVisible();
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length - 1);
    await expect(rowFor(page, '04 - Nested')).toHaveCount(0);
    await expect(rowFor(page, '02 - Sine B')).toHaveCount(1);

    // 재선택하면서 제외 항목 되돌리기: pick the folder again, then restore from the folder menu.
    await chooseFolder(page, page.getByRole('button', { name: '폴더 다시 선택' }), MUSIC_DIR);
    await expectMusicLibraryLoaded(page, MUSIC_TITLES.length - 1);
    await expect(page.getByText('이전에 보던 목록입니다.')).toHaveCount(0);
    dialog = await openFolderMenu(page);
    await dialog.getByRole('button', { name: /제외한 항목 되돌리기 \(1\)/ }).click();
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length, { timeout: 20_000 });
    await expect(rowFor(page, '04 - Nested')).toHaveCount(1);

    // 폴더 접근 초기화: empties the library but keeps recent folders.
    dialog = await openFolderMenu(page);
    await dialog.getByRole('button', { name: /폴더 접근 초기화/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('폴더를 선택해 주세요')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByText('폴더 연결을 초기화했습니다. 최근 폴더에서 다시 선택할 수 있습니다.')).toBeVisible();
    await expect(miniPlayer(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '최근 폴더 Music 다시 선택' })).toBeVisible();
    await expect(page.getByRole('button', { name: '최근 폴더 Other 다시 선택' })).toBeVisible();

    // Reload: still the empty state (folder cleared), recents persisted.
    await page.reload();
    await expect(page.getByText('폴더를 선택해 주세요')).toBeVisible();
    await expect(page.getByRole('button', { name: '최근 폴더 Music 다시 선택' })).toBeVisible();
    await expect(page.getByRole('button', { name: '최근 폴더 Other 다시 선택' })).toBeVisible();

    // Latest folder key was cleared, so the old "Other" picker hint is not shown; pick from recent.
    await chooseFolder(page, page.getByRole('button', { name: '최근 폴더 Music 다시 선택' }), MUSIC_DIR);
    await expectMusicLibraryLoaded(page);
  });
});

test.describe('cache preview & pending playback', () => {
  test('shows the cached preview after reload, plays a tapped row after re-pick, and resumes last played', async ({ page }) => {
    await loadMusicFolder(page);
    await playRow(page, '01 - Sine A');
    const mini = miniPlayer(page);
    await expect(mini).toBeVisible();
    await ensurePlaying(mini);
    await mini.getByRole('button', { name: '일시정지', exact: true }).click();
    await expect(mini.getByRole('button', { name: '재생', exact: true })).toBeVisible();

    // Fresh session: cached list shows immediately, but files must be re-picked.
    await page.reload();
    await expect(page.getByText('이전에 보던 목록입니다.')).toBeVisible({ timeout: 15_000 });
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length);
    await expect(page.locator('.subbar-count')).toHaveText(`${MUSIC_TITLES.length}개`);
    await expect(mini).toHaveCount(0);
    // The row shows as a plain cached row (no playback) and can be tapped.
    await expect(page.getByText('저장된 위치')).toHaveCount(0);

    // Tapping a cached row asks for the folder again, with the item name in the hint.
    const target = rowFor(page, '03 - Longer Track');
    await chooseFolder(page, target.locator('.row-main'), MUSIC_DIR);
    await expect(page.getByText('재생하려면 "Music" 폴더를 다시 선택해 주세요.')).toHaveCount(0);
    await expect(page.getByText('이전에 보던 목록입니다.')).toHaveCount(0);
    await ensurePlaying(mini);
    await expect(mini).toContainText('03 - Longer Track');
    await expect(target.locator('.row-main')).toHaveAttribute('aria-current', 'true');

    // Pause so the position is saved, then reload again: re-picking the folder resumes the last played item.
    await pauseIfPlaying(mini);
    await page.reload();
    await expect(page.getByText('이전에 보던 목록입니다.')).toBeVisible({ timeout: 15_000 });
    await expect(rows(page)).toHaveCount(MUSIC_TITLES.length);
    const dialog = await openFolderMenu(page);
    await expect(dialog.getByRole('button', { name: /Music/ })).toContainText('현재 목록 · 탭하면 다시 선택');
    await dialog.getByRole('button', { name: '닫기' }).click();

    await chooseFolder(page, page.getByRole('button', { name: '폴더 다시 선택' }), MUSIC_DIR);
    await ensurePlaying(mini);
    await expect(mini).toContainText('03 - Longer Track');
    await expect(page.getByText('이전에 보던 목록입니다.')).toHaveCount(0);
  });

  test('persists effects and saved presets across reloads', async ({ page }) => {
    await loadMusicFolder(page);
    await playRow(page, '01 - Sine A');
    await expect(miniPlayer(page)).toBeVisible();
    const nowPlaying = await openNowPlaying(page);
    await nowPlaying.getByRole('button', { name: '이퀄라이저' }).click();
    const eq = page.getByRole('dialog', { name: '이퀄라이저' });
    await eq.getByRole('radio', { name: '베이스 강조' }).click();
    await expect(eq.getByRole('radio', { name: '베이스 강조' })).toHaveAttribute('aria-checked', 'true');
    await nudgeSlider(eq.getByRole('slider', { name: '마스터 게인' }), 'ArrowLeft', 2);
    await expect(eq.getByRole('slider', { name: '마스터 게인' })).toHaveValue('-2');
    await eq.getByRole('button', { name: '완료' }).click();
    await nowPlaying.getByRole('button', { name: '재생 화면 닫기' }).click();

    // Reload, re-pick the folder, and check the EQ state was restored from localStorage.
    await page.reload();
    await expect(page.getByText('이전에 보던 목록입니다.')).toBeVisible({ timeout: 15_000 });
    await chooseFolder(page, page.getByRole('button', { name: '폴더 다시 선택' }), MUSIC_DIR);
    await ensurePlaying(miniPlayer(page));
    await pauseIfPlaying(miniPlayer(page));
    const dialog = await openNowPlaying(page);
    await expect(dialog.getByText('EQ: 베이스 강조 · 컴프레션 꺼짐')).toBeVisible();
    await dialog.getByRole('button', { name: '이퀄라이저' }).click();
    const eqAgain = page.getByRole('dialog', { name: '이퀄라이저' });
    await expect(eqAgain.getByRole('radio', { name: '베이스 강조' })).toHaveAttribute('aria-checked', 'true');
    await expect(eqAgain.getByRole('slider', { name: '마스터 게인' })).toHaveValue('-2');
  });
});

test.describe('video fullscreen', () => {
  test('auto-hides controls, tap reveals them, hold engages 2× with badge, drag scrubs, close returns', async ({ page }) => {
    await loadMusicFolder(page);
    await playRow(page, '05 - Test Clip');
    const mini = miniPlayer(page);
    await expect(mini).toBeVisible();
    await ensurePlaying(mini);
    const dialog = await openNowPlaying(page);
    await expect(dialog.getByRole('heading', { name: '05 - Test Clip' })).toBeVisible();
    await expect(dialog.getByText('동영상 · 마스터 게인 0 dB')).toBeVisible();

    await dialog.getByRole('button', { name: '전체화면' }).click();
    const fs = page.getByRole('dialog', { name: '전체화면 동영상' });
    await expect(fs).toBeVisible();
    const close = fs.getByRole('button', { name: '전체화면 닫기' });
    await expect(close).toBeVisible();

    // Controls hide themselves 3 s after opening.
    await expect(close).toBeHidden({ timeout: 6_000 });

    const viewport = page.viewportSize()!;
    const tapCenter = async () => {
      await page.mouse.click(viewport.width / 2, viewport.height * 0.45);
    };

    // A short tap brings the controls back without toggling them off.
    await tapCenter();
    await expect(close).toBeVisible();

    // Holding on the video for ≥250 ms while playing switches to temporary 2× (badge).
    const boost = fs.getByRole('status');
    await page.mouse.move(viewport.width / 2, viewport.height * 0.45);
    await page.mouse.down();
    await expect(boost).toHaveText('2배속', { timeout: 3_000 });
    await page.mouse.up();
    await expect(boost).toHaveCount(0);

    // Make sure controls are showing, then pause so the scrub result can be asserted.
    if (!(await close.isVisible().catch(() => false))) await tapCenter();
    await expect(close).toBeVisible();
    const playPause = fs.locator('.fs-play');
    const playPauseLabel = await playPause.getAttribute('aria-label');
    if (playPauseLabel !== '일시정지') {
      // Playback may have been blocked before the fullscreen tap; resume it so hold was meaningful.
      throw new Error('video was not playing during the hold-to-2× check');
    }
    await playPause.click();
    await expect(playPause).toHaveAttribute('aria-label', '재생');

    // Press the seek slider at its midpoint: pointer scrubbing moves playback to ~6 s (half of
    // the 12 s clip). Pressing at the target position keeps the result identical in WebKit,
    // whose native range input jumps on pointerdown but ignores synthetic mouse-move drags.
    const slider = fs.getByRole('slider', { name: '동영상 탐색' });
    const box = (await slider.boundingBox())!;
    const midX = box.x + box.width * 0.5;
    const y = box.y + box.height / 2;
    await page.mouse.move(midX, y);
    await page.mouse.down();
    await page.mouse.move(midX + 2, y, { steps: 2 });
    await page.mouse.move(midX, y, { steps: 2 });
    await page.mouse.up();
    await expect(fs.locator('.fs-times span').first()).toHaveText(/0:0[5-6]/);
    await expect(fs.getByText('2배속')).toHaveCount(0);

    // Close fullscreen: back to now playing.
    await close.click();
    await expect(fs).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: '05 - Test Clip' })).toBeVisible();
  });
});

// Unused import guard: folderDialog and pickFolderFromEmptyState are exercised above through helpers.
void folderDialog;
