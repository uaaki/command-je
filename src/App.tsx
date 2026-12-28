import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  Palette,
  Upload,
  X,
} from 'lucide-react';
import { COMMANDS } from './data/commands';
import { getMcmetaCommandCount } from './data/mcmetaMirror';
import { MC_VERSIONS, VERSION_MAP } from './data/versionRegistry';
import { MCVersionId } from './types/commands';
import {
  MAX_BOOKMARKS,
  ThemeId,
  sanitizeCommandId,
  sanitizeNote,
  sanitizeTheme,
  sanitizeVersion,
} from './services/userSync';
import { CommandSearchView } from './components/CommandSearchView';
import { GameruleTableView } from './components/GameruleTableView';
import { ChangelogView } from './components/ChangelogView';
import { MirrorView } from './components/MirrorView';

type AppTab = 'search' | 'gamerules' | 'changelog' | 'mirror';

const THEMES: { id: ThemeId; label: string; swatch: string }[] = [
  { id: 'obsidian', label: '옵시디언', swatch: '#10b981' },
  { id: 'paper', label: '페이퍼', swatch: '#f5f7fa' },
  { id: 'slate', label: '슬레이트', swatch: '#38bdf8' },
  { id: 'redstone', label: '레드스톤', swatch: '#f97316' },
  { id: 'cherry', label: '벚꽃', swatch: '#db2777' },
];

const STORAGE_VERSION = 'commandlab_search_version_v2';
const STORAGE_BOOKMARKS = 'commandlab_search_bookmarks_v2';
const STORAGE_NOTES = 'commandlab_search_notes_v1';
const STORAGE_THEME = 'commandlab_theme_v1';

const VALID_CMD_IDS = new Set(COMMANDS.map((c) => c.id));

function readInitialUrlState() {
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  const vParam = params.get('v');
  const cmdParam = params.get('cmd');
  const qParam = params.get('q');

  const tab: AppTab =
    tabParam === 'gamerules' ||
    tabParam === 'changelog' ||
    tabParam === 'mirror' ||
    tabParam === 'search'
      ? tabParam
      : 'search';

  const version = vParam && VERSION_MAP[vParam as MCVersionId]
    ? (vParam as MCVersionId)
    : null;

  const cmd = cmdParam && VALID_CMD_IDS.has(cmdParam) ? cmdParam : null;
  return { tab, version, cmd, q: qParam || '' };
}

export default function App() {
  const initialUrl = useRef(readInitialUrlState()).current;

  const [activeTab, setActiveTab] = useState<AppTab>(initialUrl.tab);
  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = localStorage.getItem(STORAGE_THEME);
    return sanitizeTheme(saved || 'obsidian');
  });
  const [selectedVersion, setSelectedVersion] = useState<MCVersionId>(() => {
    if (initialUrl.version) return initialUrl.version;
    const saved = localStorage.getItem(STORAGE_VERSION);
    return sanitizeVersion(saved || '26.4');
  });
  const [query, setQuery] = useState(initialUrl.q);
  const [selectedCommandId, setSelectedCommandId] = useState(initialUrl.cmd || 'execute');
  const [mirrorInitialCmd, setMirrorInitialCmd] = useState<string | null>(null);
  const [onlyBookmarks, setOnlyBookmarks] = useState(false);

  const [bookmarks, setBookmarks] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_BOOKMARKS);
      const parsed = raw ? JSON.parse(raw) : ['execute', 'gamerule', 'stopwatch', 'swing'];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((id): id is string => typeof id === 'string' && VALID_CMD_IDS.has(id));
    } catch {
      return ['execute', 'gamerule', 'stopwatch', 'swing'];
    }
  });

  const [notes, setNotes] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_NOTES);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const flashSyncMessage = (msg: string) => {
    setSyncMessage(msg);
    window.setTimeout(() => setSyncMessage((cur) => (cur === msg ? null : cur)), 2800);
  };

  // Close bookmark menu on outside click or Escape key
  useEffect(() => {
    if (!menuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  // Persist local state always (instant cache & guest fallback)
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_THEME, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(STORAGE_VERSION, selectedVersion);
  }, [selectedVersion]);

  useEffect(() => {
    localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify(bookmarks));
  }, [bookmarks]);

  useEffect(() => {
    localStorage.setItem(STORAGE_NOTES, JSON.stringify(notes));
  }, [notes]);

  // Shareable URL deep-linking (without polluting history stack)
  useEffect(() => {
    const params = new URLSearchParams();
    params.set('v', selectedVersion);
    if (activeTab !== 'search') params.set('tab', activeTab);
    if (activeTab === 'search' && selectedCommandId) params.set('cmd', selectedCommandId);
    if (activeTab === 'search' && query.trim()) params.set('q', query.trim());
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }, [selectedVersion, activeTab, selectedCommandId, query]);

  const handleChangeTheme = (nextTheme: ThemeId) => {
    setTheme(nextTheme);
  };

  const handleChangeVersion = (nextVersion: MCVersionId) => {
    setSelectedVersion(nextVersion);
  };

  const toggleBookmark = (id: string) => {
    const cleanId = sanitizeCommandId(id);
    if (!cleanId) return;

    const exists = bookmarks.includes(cleanId);
    const next = exists
      ? bookmarks.filter((x) => x !== cleanId)
      : [...bookmarks.slice(0, MAX_BOOKMARKS - 1), cleanId];
    setBookmarks(next);
  };

  const handleSaveNote = (commandId: string, rawNote: string) => {
    const cleanId = sanitizeCommandId(commandId);
    if (!cleanId) return;
    const note = sanitizeNote(rawNote);
    setNotes((prev) => ({ ...prev, [cleanId]: note }));
    if (!bookmarks.includes(cleanId)) {
      setBookmarks((prev) => [...prev.slice(0, MAX_BOOKMARKS - 1), cleanId]);
    }
    flashSyncMessage('메모를 이 브라우저에 저장했습니다');
  };

  const handleExportBookmarks = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: selectedVersion,
      theme,
      bookmarks,
      notes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `commandlab-bookmarks-${selectedVersion}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashSyncMessage('북마크 백업 파일을 저장했습니다');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const importedIds: string[] = Array.isArray(parsed.bookmarks)
        ? parsed.bookmarks
            .filter((x: unknown): x is string => typeof x === 'string')
            .map((x: string) => sanitizeCommandId(x))
            .filter((x: string | null): x is string => Boolean(x && VALID_CMD_IDS.has(x)))
        : [];
      const importedNotes: Record<string, string> = {};
      if (parsed.notes && typeof parsed.notes === 'object') {
        for (const [k, v] of Object.entries(parsed.notes)) {
          const cid = sanitizeCommandId(k);
          if (cid && typeof v === 'string') importedNotes[cid] = sanitizeNote(v);
        }
      }
      const uniqueImported = Array.from(new Set(importedIds));
      const nextIds = Array.from(new Set([...bookmarks, ...uniqueImported])).slice(
        0,
        MAX_BOOKMARKS,
      );
      const nextNotes = { ...notes, ...importedNotes };
      setBookmarks(nextIds);
      setNotes(nextNotes);

      const uniqueAllowed = uniqueImported.filter((id) => nextIds.includes(id));
      const truncated = uniqueImported.length > uniqueAllowed.length;
      flashSyncMessage(
        truncated
          ? `${uniqueAllowed.length}개 북마크를 가져왔습니다 (최대 ${MAX_BOOKMARKS}개 제한)`
          : `${uniqueAllowed.length}개 북마크를 가져왔습니다`,
      );
    } catch {
      flashSyncMessage('올바른 백업 JSON 파일이 아닙니다');
    }
  };

  const handleJumpToVersion = (ver: MCVersionId) => {
    handleChangeVersion(ver);
    setActiveTab('search');
  };

  const handleJumpToCommand = (cmdId: string, ver: MCVersionId) => {
    handleChangeVersion(ver);
    setSelectedCommandId(cmdId);
    setQuery('');
    setOnlyBookmarks(false);
    setActiveTab('search');
  };

  const handleOpenMirrorCommand = (cmdName: string, ver: MCVersionId) => {
    handleChangeVersion(ver);
    setMirrorInitialCmd(cmdName);
    setActiveTab('mirror');
  };

  const versionMeta = VERSION_MAP[selectedVersion];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Clean 3-Zone Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--divider)] bg-[var(--bg-header)] backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-4 px-5 sm:px-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab('search');
              setOnlyBookmarks(false);
            }}
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--divider-strong)] bg-[var(--bg-code)] font-mono text-[13px] font-semibold text-[var(--accent-text)]"
            >
              /
            </span>
            <span className="font-display text-[17px] font-bold tracking-tight text-[var(--text-primary)]">
              CommandLab
            </span>
            <span className="hidden rounded border border-[var(--divider)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--text-muted)] sm:inline-block">
              JE
            </span>
          </button>

          <nav className="flex h-full items-center gap-5 overflow-x-auto sm:gap-8">
            {(
              [
                ['search', '명령어 검색'],
                ['gamerules', '게임룰 비교'],
                ['changelog', '버전별 변경점'],
                ['mirror', '공식 미러'],
              ] as const
            ).map(([id, label]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`relative flex h-full items-center text-[13.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Compact Theme Swatches + Bookmark & Cloud Sync */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              role="radiogroup"
              aria-label="테마 선택"
              className="hidden md:flex items-center gap-1 rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] px-1.5 py-1"
            >
              <Palette className="ml-1 mr-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-subtle)]" />
              {THEMES.map((t) => {
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={`${t.label} 테마`}
                    title={t.label}
                    onClick={() => handleChangeTheme(t.id)}
                    className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                      active
                        ? 'bg-[var(--bg-active)] ring-1 ring-[var(--divider-strong)]'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-3 w-3 rounded-full border border-black/20"
                      style={{ backgroundColor: t.swatch }}
                    />
                  </button>
                );
              })}
            </div>

            <div ref={menuContainerRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  menuOpen || (onlyBookmarks && activeTab === 'search')
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--divider)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--divider-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Bookmark
                  className="h-3.5 w-3.5"
                  fill={onlyBookmarks ? 'currentColor' : 'none'}
                />
                <span className="tabular-nums">
                  북마크 {bookmarks.length}
                </span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] p-4 shadow-lg">
                  <div className="flex items-center justify-between border-b border-[var(--divider)] pb-3">
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      북마크 및 환경 설정
                    </span>
                    <button
                      type="button"
                      onClick={() => setMenuOpen(false)}
                      aria-label="닫기"
                      className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Mobile Theme Picker inside menu */}
                  <div className="mt-3 flex items-center justify-between rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3 py-2 md:hidden">
                    <span className="text-[12.5px] text-[var(--text-muted)]">테마</span>
                    <div className="flex items-center gap-1.5">
                      {THEMES.map((t) => {
                        const active = theme === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            aria-label={`${t.label} 테마`}
                            title={t.label}
                            onClick={() => handleChangeTheme(t.id)}
                            className={`flex h-6 w-6 items-center justify-center rounded-md ${
                              active ? 'bg-[var(--bg-active)] ring-1 ring-[var(--accent)]' : ''
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-3 w-3 rounded-full border border-black/20"
                              style={{ backgroundColor: t.swatch }}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Filter toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('search');
                      setOnlyBookmarks((v) => !v);
                      setMenuOpen(false);
                    }}
                    className="mt-3 flex w-full items-center justify-between rounded-lg bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[13px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    <span>{onlyBookmarks ? '전체 명령어 보기' : '북마크한 명령어만 보기'}</span>
                    <span className="tabular-nums font-mono text-[var(--accent-text)]">
                      {bookmarks.length}
                    </span>
                  </button>

                  {/* Local Storage Notice */}
                  <div className="mt-3 border-t border-[var(--divider)] pt-3">
                    <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                      북마크·메모·테마는 이 브라우저에 자동 저장되며, JSON 파일로 백업하거나 복원할 수 있습니다.
                    </p>
                  </div>

                  {/* Export / Import Backup */}
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--divider)] pt-3">
                    <button
                      type="button"
                      onClick={handleExportBookmarks}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--divider)] px-2.5 py-2 text-[12px] text-[var(--text-secondary)] transition-colors hover:border-[var(--divider-strong)] hover:text-[var(--text-primary)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      내보내기
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--divider)] px-2.5 py-2 text-[12px] text-[var(--text-secondary)] transition-colors hover:border-[var(--divider-strong)] hover:text-[var(--text-primary)]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      가져오기
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Streamlined Version Strip */}
      <div className="border-b border-[var(--divider)] bg-[var(--bg-strip)]">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-2.5 px-5 py-3 sm:px-8">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {MC_VERSIONS.map((v, idx) => {
              const active = v.id === selectedVersion;
              const isEraBoundary = idx > 0 && MC_VERSIONS[idx - 1].id.startsWith('26.') && v.id.startsWith('1.21.');
              return (
                <div key={v.id} className="flex items-center shrink-0">
                  {isEraBoundary && (
                    <span
                      aria-hidden="true"
                      className="mx-1.5 h-3.5 w-px bg-[var(--divider-strong)]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleChangeVersion(v.id)}
                    className={`rounded-md px-2.5 py-1 font-mono text-[12.5px] transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {v.id}
                  </button>
                </div>
              );
            })}
          </div>

          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[var(--text-muted)]">
            <span className="font-mono font-semibold text-[var(--text-secondary)]">
              JE {versionMeta.id}
            </span>
            <span aria-hidden="true" className="text-[var(--divider-strong)]">·</span>
            <span>{versionMeta.codename}</span>
            <span aria-hidden="true" className="text-[var(--divider-strong)]">·</span>
            <span className="font-mono tabular-nums text-[var(--text-subtle)]">{versionMeta.releasedAt}</span>
            <span aria-hidden="true" className="text-[var(--divider-strong)]">·</span>
            <span className="text-[var(--text-secondary)]">{versionMeta.summary}</span>
            <span aria-hidden="true" className="text-[var(--divider-strong)]">·</span>
            <span className="tabular-nums text-[var(--text-subtle)]">
              공식 {getMcmetaCommandCount(selectedVersion)}개 명령어
            </span>
          </p>
        </div>
      </div>

      {/* Main Workspace */}
      <main className="mx-auto max-w-[1360px] px-5 py-7 sm:px-8 sm:py-9">
        {activeTab === 'search' && (
          <CommandSearchView
            selectedVersion={selectedVersion}
            query={query}
            onQueryChange={setQuery}
            selectedCommandId={selectedCommandId}
            onSelectCommand={setSelectedCommandId}
            bookmarks={bookmarks}
            notes={notes}
            onToggleBookmark={toggleBookmark}
            onSaveNote={handleSaveNote}
            onlyBookmarks={onlyBookmarks}
            onClearOnlyBookmarks={() => setOnlyBookmarks(false)}
          />
        )}

        {activeTab === 'gamerules' && (
          <GameruleTableView selectedVersion={selectedVersion} />
        )}

        {activeTab === 'changelog' && (
          <ChangelogView
            selectedVersion={selectedVersion}
            onJumpToVersion={handleJumpToVersion}
            onJumpToCommand={handleJumpToCommand}
            onOpenMirrorCommand={handleOpenMirrorCommand}
          />
        )}

        {activeTab === 'mirror' && (
          <MirrorView
            selectedVersion={selectedVersion}
            initialCommand={mirrorInitialCmd}
            onJumpToCuratedCommand={(cmdId) => {
              setSelectedCommandId(cmdId);
              setQuery('');
              setOnlyBookmarks(false);
              setActiveTab('search');
            }}
          />
        )}
      </main>

      {/* Brief non-blocking toast for sync/backup actions */}
      {syncMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 rounded-lg border border-[var(--divider-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13px] text-[var(--text-primary)] shadow-lg"
        >
          {syncMessage}
        </div>
      )}
    </div>
  );
}
