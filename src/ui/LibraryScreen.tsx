import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { applyCustomOrder } from '../library/sort';
import { computeDisplayedItems } from '../library/view';
import {
  clearFolderAccess,
  excludeItem,
  openFolderPicker,
  openIndividualFilesPicker,
  playItemFromLibrary,
  rescanCurrent,
  restoreExcluded,
} from '../library/libraryController';
import { SORT_LABELS, SORT_OPTIONS } from '../library/sort';
import { useLibraryStore, type RecentFolder } from '../stores/libraryStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { useUiStore } from '../stores/uiStore';
import type { MediaItem } from '../types';
import { APP_VERSION_LABEL } from '../version';
import { Icon } from './icons';
import { MiniPlayer } from './MiniPlayer';
import { ConfirmDialog, Sheet } from './Sheet';
import { SongRow } from './SongRow';

const SORT_HINTS: Record<(typeof SORT_OPTIONS)[number], string> = {
  name: '제목 가나다순',
  fileSize: '파일이 큰 항목부터',
  creationDate: '최근에 수정된 항목부터',
  custom: '손잡이를 드래그해 직접 순서를 정합니다',
};

function Banner({
  tone,
  children,
  onDismiss,
}: {
  tone: 'info' | 'warn' | 'error';
  children: ReactNode;
  onDismiss?: () => void;
}) {
  return (
    <div className={`banner banner-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div className="banner-text">{children}</div>
      {onDismiss && (
        <button type="button" className="icon-btn banner-close" onClick={onDismiss} aria-label="알림 닫기">
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

interface EmptyFolderProps {
  recentFolders: RecentFolder[];
  onPickFolder: () => void;
  onPickFiles: () => void;
  onOpenRecent: (entry: RecentFolder) => void;
}

function EmptyFolder({ recentFolders, onPickFolder, onPickFiles, onOpenRecent }: EmptyFolderProps) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon name="folder" size={46} />
      </div>
      <h2 className="empty-title">폴더를 선택해 주세요</h2>
      <p className="empty-desc">
        음악이나 동영상이 담긴 폴더를 선택하면 목록이 표시됩니다. Safari·iOS 18.4 이상에서 폴더 선택을 지원합니다.
      </p>
      <div className="empty-actions">
        <button type="button" className="btn btn-primary" onClick={onPickFolder}>
          <Icon name="folderPlus" size={19} />
          폴더 선택하기
        </button>
        <button type="button" className="btn btn-plain" onClick={onPickFiles}>
          파일 여러 개 선택
        </button>
      </div>

      {recentFolders.length > 0 && (
        <div className="recent-box">
          <h3 className="recent-title">최근 폴더</h3>
          <div className="recent-list">
            {recentFolders.map((entry) => (
              <button
                key={entry.key}
                type="button"
                className="recent-item"
                onClick={() => onOpenRecent(entry)}
                aria-label={`최근 폴더 ${entry.name} 다시 선택`}
              >
                <Icon name="clock" size={18} className="recent-icon" />
                <span className="recent-text">
                  <span className="recent-name">{entry.name}</span>
                  <span className="recent-sub">탭하면 같은 폴더를 다시 선택합니다</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="empty-tip">
        Safari 공유 메뉴의 ‘홈 화면에 추가’로 앱처럼 열 수 있습니다. 브라우저는 보안상 폴더를 기억하지 못하므로, 다시
        열 때는 같은 폴더를 한 번 더 선택해 주세요.
      </p>
      <p className="version-label">{APP_VERSION_LABEL}</p>
    </div>
  );
}

export function LibraryScreen() {
  const items = useLibraryStore((state) => state.items);
  const folderKey = useLibraryStore((state) => state.folderKey);
  const folderName = useLibraryStore((state) => state.folderName);
  const filesAvailable = useLibraryStore((state) => state.filesAvailable);
  const hydrating = useLibraryStore((state) => state.hydrating);
  const scanning = useLibraryStore((state) => state.scanning);
  const scanProgress = useLibraryStore((state) => state.scanProgress);
  const scanError = useLibraryStore((state) => state.scanError);
  const notice = useLibraryStore((state) => state.notice);
  const favorites = useLibraryStore((state) => state.favorites);
  const favoritesOnly = useLibraryStore((state) => state.favoritesOnly);
  const excludedIds = useLibraryStore((state) => state.excludedIds);
  const sortOption = useLibraryStore((state) => state.sortOption);
  const customOrder = useLibraryStore((state) => state.customOrder);
  const editingOrder = useLibraryStore((state) => state.editingOrder);
  const draftOrder = useLibraryStore((state) => state.draftOrder);
  const recentFolders = useLibraryStore((state) => state.recentFolders);

  const toggleFavorite = useLibraryStore((state) => state.toggleFavorite);
  const setFavoritesOnly = useLibraryStore((state) => state.setFavoritesOnly);
  const setScanError = useLibraryStore((state) => state.setScanError);
  const setNotice = useLibraryStore((state) => state.setNotice);
  const setSortOption = useLibraryStore((state) => state.setSortOption);
  const startOrderEdit = useLibraryStore((state) => state.startOrderEdit);
  const commitOrderEdit = useLibraryStore((state) => state.commitOrderEdit);
  const moveDraftItem = useLibraryStore((state) => state.moveDraftItem);

  const currentItemId = usePlaybackStore((state) => state.currentItem?.id ?? null);
  const folderHint = useUiStore((state) => state.folderHint);
  const setNowPlayingOpen = useUiStore((state) => state.setNowPlayingOpen);

  const [sortOpen, setSortOpen] = useState(false);
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const [menuItemId, setMenuItemId] = useState<string | null>(null);
  const [excludeTarget, setExcludeTarget] = useState<MediaItem | null>(null);

  // Transient notices disappear on their own.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => useLibraryStore.getState().setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const displayed = useMemo(() => {
    if (editingOrder && draftOrder && sortOption === 'custom' && !favoritesOnly) {
      return applyCustomOrder(items, draftOrder);
    }
    return computeDisplayedItems(items, { sortOption, customOrder, favoritesOnly, favorites });
  }, [items, sortOption, customOrder, favoritesOnly, favorites, editingOrder, draftOrder]);

  const displayedIds = useMemo(() => displayed.map((item) => item.id), [displayed]);
  const displayedIdsRef = useRef(displayedIds);
  displayedIdsRef.current = displayedIds;

  const menuItem = menuItemId ? items.find((item) => item.id === menuItemId) ?? null : null;

  // ------------------------------------------------------------ drag reorder (R19W)
  const listRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{ id: string; pointerId: number } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const handleDragStart = (event: ReactPointerEvent<HTMLButtonElement>, id: string) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is best-effort */
    }
    dragStateRef.current = { id, pointerId: event.pointerId };
    setDragId(id);
  };

  /**
   * Touch-friendly reordering: works with pointer events only (HTML5 drag and
   * drop does not work on touch Safari). The hovered row is found through its
   * bounding box, then the dragged item is moved before or after that row.
   */
  const handleDragMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    const container = listRef.current;
    if (!state || state.pointerId !== event.pointerId || !container) return;
    const order = displayedIdsRef.current;
    const currentIndex = order.indexOf(state.id);
    if (currentIndex < 0) return;
    const remaining = order.filter((id) => id !== state.id);
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-row-id]'));
    let target: number | null = null;
    for (const row of rows) {
      const rowId = row.dataset.rowId;
      if (!rowId || rowId === state.id) continue;
      const rect = row.getBoundingClientRect();
      if (event.clientY >= rect.top && event.clientY <= rect.bottom) {
        const base = remaining.indexOf(rowId);
        if (base < 0) continue;
        target = event.clientY > rect.top + rect.height / 2 ? base + 1 : base;
        break;
      }
    }
    if (target === null) {
      const first = rows[0]?.getBoundingClientRect();
      const last = rows[rows.length - 1]?.getBoundingClientRect();
      if (first && event.clientY < first.top) target = 0;
      else if (last && event.clientY > last.bottom) target = remaining.length;
    }
    if (target === null || target === currentIndex) return;
    moveDraftItem(state.id, target);
  };

  const handleDragEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    setDragId(null);
  };

  // ---------------------------------------------------------------- actions
  const pickFolder = () => {
    void openFolderPicker('auto');
  };

  const pickFiles = () => {
    void openIndividualFilesPicker();
  };

  const openRecent = (entry: RecentFolder) => {
    void openFolderPicker('auto', `"${entry.name}" 폴더를 다시 선택해 주세요.`);
  };

  const toggleEditOrder = () => {
    if (editingOrder) commitOrderEdit();
    else startOrderEdit();
  };

  const handlePlay = (item: MediaItem) => {
    void playItemFromLibrary(item);
  };

  const folderLabel = folderName ?? '';
  const hasFolder = folderKey !== null;
  const progressText =
    scanProgress && scanProgress.total > 0 ? ` (${scanProgress.done}/${scanProgress.total})` : '';
  const previewOnly = items.length > 0 && !filesAvailable && !scanning;
  const canEditOrder = sortOption === 'custom' && !favoritesOnly && items.length > 0 && !scanning;

  return (
    <div className="screen library-screen">
      <header className="topbar">
        <button
          type="button"
          className="icon-btn"
          onClick={() => setSortOpen(true)}
          aria-label="정렬"
          disabled={scanning}
        >
          <Icon name="sort" size={23} />
        </button>
        <h1 className="topbar-title">내 미디어</h1>
        <div className="topbar-right">
          {canEditOrder && (
            <button type="button" className="text-btn" onClick={toggleEditOrder}>
              {editingOrder ? '완료' : '편집'}
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setFolderMenuOpen(true)}
            aria-label="폴더 메뉴"
          >
            <Icon name="more" size={25} />
          </button>
        </div>
      </header>

      {hasFolder && (items.length > 0 || scanning) && (
        <div className="subbar">
          <span className="folder-chip" title={folderLabel}>
            <Icon name="folder" size={15} />
            <span className="folder-chip-name">{folderLabel}</span>
          </span>
          <span className="subbar-count">{items.length}개</span>
          <button
            type="button"
            className={`chip${favoritesOnly ? ' chip-active' : ''}`}
            aria-pressed={favoritesOnly}
            onClick={() => setFavoritesOnly(!favoritesOnly)}
          >
            <Icon name="star" size={13} filled={favoritesOnly} />
            즐겨찾기만
          </button>
        </div>
      )}

      <main className="library-scroll">
        {folderHint && <Banner tone="info">{folderHint}</Banner>}
        {scanError && (
          <Banner tone="error" onDismiss={() => setScanError(null)}>
            {scanError}
          </Banner>
        )}
        {notice && (
          <Banner tone="info" onDismiss={() => setNotice(null)}>
            {notice}
          </Banner>
        )}
        {previewOnly && (
          <Banner tone="warn">
            <span>
              이전에 보던 목록입니다. 재생하거나 최신 상태로 업데이트하려면 폴더를 다시 선택해 주세요.
            </span>
            <button type="button" className="banner-action" onClick={pickFolder}>
              폴더 다시 선택
            </button>
          </Banner>
        )}
        {editingOrder && (
          <Banner tone="info">
            오른쪽 손잡이를 위아래로 드래그해 순서를 바꾸세요. ‘완료’를 누르면 저장됩니다.
          </Banner>
        )}

        {scanning && items.length === 0 ? (
          <div className="center-state">
            <Spinner />
            <p className="center-title">스캔 중…{progressText}</p>
            <p className="center-desc">파일의 메타데이터와 앨범 커버를 읽고 있습니다.</p>
          </div>
        ) : !hasFolder && items.length === 0 ? (
          <EmptyFolder
            recentFolders={recentFolders}
            onPickFolder={pickFolder}
            onPickFiles={pickFiles}
            onOpenRecent={openRecent}
          />
        ) : items.length === 0 ? (
          hydrating ? (
            <div className="center-state">
              <Spinner />
              <p className="center-title">목록을 불러오는 중…</p>
              <p className="center-desc">이전에 사용하던 폴더 정보를 읽고 있습니다.</p>
            </div>
          ) : (
            <div className="center-state">
              <div className="empty-icon">
                <Icon name="folder" size={40} />
              </div>
              <p className="center-title">폴더에 재생 가능한 파일이 없습니다</p>
              <p className="center-desc">
                지원 형식: mp3, m4a, wav, flac, aac, mp4, m4v, mov. 다른 폴더를 선택해 보세요.
              </p>
              <div className="empty-actions">
                <button type="button" className="btn btn-primary" onClick={pickFolder}>
                  폴더 다시 선택
                </button>
              </div>
            </div>
          )
        ) : (
          <>
            {scanning && (
              <div className="list-status" role="status">
                <Spinner />
                <span>목록 업데이트 중…{progressText}</span>
              </div>
            )}
            {displayed.length === 0 ? (
              <div className="center-state">
                <p className="center-title">즐겨찾기한 항목이 없습니다</p>
                <p className="center-desc">목록의 별 아이콘을 눌러 즐겨찾기에 추가해 보세요.</p>
                <div className="empty-actions">
                  <button type="button" className="btn btn-plain" onClick={() => setFavoritesOnly(false)}>
                    전체 보기
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={`song-list${editingOrder ? ' editing' : ''}`}
                role="list"
                aria-label={`${folderLabel || '내 미디어'} 목록`}
                ref={listRef}
              >
                {displayed.map((item) => (
                  <SongRow
                    key={item.id}
                    item={item}
                    isCurrent={currentItemId === item.id}
                    isFavorite={favoriteSet.has(item.id)}
                    editing={editingOrder}
                    dragging={dragId === item.id}
                    onPlay={handlePlay}
                    onToggleFavorite={toggleFavorite}
                    onOpenMenu={setMenuItemId}
                    dragHandle={
                      editingOrder
                        ? {
                            onPointerDown: (event) => handleDragStart(event, item.id),
                            onPointerMove: handleDragMove,
                            onPointerUp: handleDragEnd,
                            onPointerCancel: handleDragEnd,
                          }
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <MiniPlayer onOpen={() => setNowPlayingOpen(true)} />

      {sortOpen && (
        <Sheet title="정렬" onClose={() => setSortOpen(false)}>
          <div className="menu-list" role="menu" aria-label="정렬 방식">
            {SORT_OPTIONS.map((option) => {
              const active = sortOption === option;
              return (
                <button
                  key={option}
                  type="button"
                  className="menu-row"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setSortOption(option);
                    setSortOpen(false);
                  }}
                >
                  <span className="menu-row-text">
                    <span className="menu-row-title">{SORT_LABELS[option]}</span>
                    <span className="menu-row-sub">{SORT_HINTS[option]}</span>
                  </span>
                  {active && (
                    <span className="menu-row-check">
                      <Icon name="check" size={20} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Sheet>
      )}

      {folderMenuOpen && (
        <Sheet title="폴더" onClose={() => setFolderMenuOpen(false)}>
          {recentFolders.length > 0 && (
            <section className="menu-section">
              <h3 className="menu-heading">최근 폴더</h3>
              <div className="menu-list">
                {recentFolders.map((entry) => {
                  const current = entry.key === folderKey;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      className="menu-row"
                      onClick={() => {
                        setFolderMenuOpen(false);
                        openRecent(entry);
                      }}
                    >
                      <span className={`menu-row-icon${current ? ' active' : ''}`}>
                        <Icon name={current ? 'check' : 'folder'} size={20} />
                      </span>
                      <span className="menu-row-text">
                        <span className="menu-row-title">{entry.name}</span>
                        <span className="menu-row-sub">
                          {current ? '현재 목록 · 탭하면 다시 선택' : '탭하면 같은 폴더를 다시 선택'}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="menu-section">
            <div className="menu-list">
              <button
                type="button"
                className="menu-row"
                onClick={() => {
                  setFolderMenuOpen(false);
                  pickFolder();
                }}
              >
                <span className="menu-row-icon">
                  <Icon name="folderPlus" size={20} />
                </span>
                <span className="menu-row-title">새 폴더 선택</span>
              </button>
              <button
                type="button"
                className="menu-row"
                onClick={() => {
                  setFolderMenuOpen(false);
                  pickFiles();
                }}
              >
                <span className="menu-row-icon">
                  <Icon name="music" size={20} />
                </span>
                <span className="menu-row-text">
                  <span className="menu-row-title">파일 여러 개 선택</span>
                  <span className="menu-row-sub">폴더 선택을 지원하지 않는 브라우저용</span>
                </span>
              </button>
              {hasFolder && (
                <button
                  type="button"
                  className="menu-row"
                  onClick={() => {
                    setFolderMenuOpen(false);
                    void rescanCurrent();
                  }}
                >
                  <span className="menu-row-icon">
                    <Icon name="refresh" size={20} />
                  </span>
                  <span className="menu-row-text">
                    <span className="menu-row-title">다시 스캔</span>
                    <span className="menu-row-sub">캐시를 지우고 전체를 다시 읽습니다</span>
                  </span>
                </button>
              )}
              {excludedIds.length > 0 && (
                <button
                  type="button"
                  className="menu-row"
                  onClick={() => {
                    setFolderMenuOpen(false);
                    void restoreExcluded();
                  }}
                >
                  <span className="menu-row-icon">
                    <Icon name="refresh" size={20} />
                  </span>
                  <span className="menu-row-text">
                    <span className="menu-row-title">제외한 항목 되돌리기 ({excludedIds.length})</span>
                    <span className="menu-row-sub">제외했던 파일을 목록에 다시 표시합니다</span>
                  </span>
                </button>
              )}
              {hasFolder && (
                <button
                  type="button"
                  className="menu-row destructive"
                  onClick={() => {
                    setFolderMenuOpen(false);
                    setSortOpen(false);
                    clearFolderAccess();
                  }}
                >
                  <span className="menu-row-icon">
                    <Icon name="close" size={20} />
                  </span>
                  <span className="menu-row-text">
                    <span className="menu-row-title">폴더 접근 초기화</span>
                    <span className="menu-row-sub">목록을 비웁니다. 최근 폴더와 캐시는 유지됩니다</span>
                  </span>
                </button>
              )}
            </div>
          </section>
          <p className="version-label version-footer">내 미디어 · {APP_VERSION_LABEL}</p>
        </Sheet>
      )}

      {menuItem && (
        <Sheet title={menuItem.title} onClose={() => setMenuItemId(null)}>
          <div className="menu-list">
            <button
              type="button"
              className="menu-row"
              onClick={() => {
                setMenuItemId(null);
                handlePlay(menuItem);
              }}
            >
              <span className="menu-row-icon">
                <Icon name="play" size={19} />
              </span>
              <span className="menu-row-title">재생</span>
            </button>
            <button
              type="button"
              className="menu-row"
              onClick={() => {
                toggleFavorite(menuItem.id);
                setMenuItemId(null);
              }}
            >
              <span className={`menu-row-icon${favoriteSet.has(menuItem.id) ? ' star-on' : ''}`}>
                <Icon name="star" size={20} filled={favoriteSet.has(menuItem.id)} />
              </span>
              <span className="menu-row-title">
                {favoriteSet.has(menuItem.id) ? '즐겨찾기 해제' : '즐겨찾기 추가'}
              </span>
            </button>
            <button
              type="button"
              className="menu-row destructive"
              onClick={() => {
                setMenuItemId(null);
                setExcludeTarget(menuItem);
              }}
            >
              <span className="menu-row-icon">
                <Icon name="trash" size={20} />
              </span>
              <span className="menu-row-text">
                <span className="menu-row-title">목록에서 제외</span>
                <span className="menu-row-sub">원본 파일은 삭제되지 않습니다</span>
              </span>
            </button>
          </div>
        </Sheet>
      )}

      {excludeTarget && (
        <ConfirmDialog
          title={`'${excludeTarget.title}' 항목을 목록에서 제외할까요?`}
          message="브라우저는 기기에서 파일을 삭제할 수 없습니다. 대신 이 항목을 목록에서 숨기고 기억해 두어, 같은 폴더를 다시 선택해도 표시하지 않습니다. 폴더 메뉴의 ‘제외한 항목 되돌리기’로 복원할 수 있습니다."
          confirmLabel="제외"
          destructive
          onCancel={() => setExcludeTarget(null)}
          onConfirm={() => {
            const target = excludeTarget;
            setExcludeTarget(null);
            void excludeItem(target.id);
          }}
        />
      )}
    </div>
  );
}
