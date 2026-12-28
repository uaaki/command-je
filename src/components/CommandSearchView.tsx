import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Bookmark,
  Check,
  Copy,
  GitCompareArrows,
  Link2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { COMMANDS } from '../data/commands';
import {
  MCMETA_INFO,
  diffMcmetaSnapshots,
  getMcmetaSnapshot,
} from '../data/mcmetaMirror';
import {
  CATEGORY_LABELS,
  MC_VERSIONS,
  VERSION_MAP,
  isVersionAtLeast,
  isVersionAtMost,
} from '../data/versionRegistry';
import {
  CommandCategory,
  CommandEntry,
  ExecutionEnv,
  MCVersionId,
} from '../types/commands';
import { MAX_NOTE_LEN } from '../services/userSync';

interface CommandSearchViewProps {
  selectedVersion: MCVersionId;
  query: string;
  onQueryChange: (q: string) => void;
  selectedCommandId: string;
  onSelectCommand: (id: string) => void;
  bookmarks: string[];
  notes: Record<string, string>;
  onToggleBookmark: (id: string) => void;
  onSaveNote: (commandId: string, note: string) => void;
  onlyBookmarks: boolean;
  onClearOnlyBookmarks: () => void;
}

const ENV_LABELS: Record<ExecutionEnv | 'all', string> = {
  all: '모든 환경',
  chat: '인게임 채팅',
  command_block: '커맨드 블록',
  console: '서버 콘솔',
};

const ENV_SHORT_LABELS: Record<ExecutionEnv, string> = {
  chat: '채팅',
  command_block: '커맨드 블록',
  console: '콘솔',
};

const PERMISSION_LABELS: Record<number, string> = {
  0: 'Lv.0 모두',
  1: 'Lv.1 중재자',
  2: 'Lv.2 OP · 커맨드 블록',
  3: 'Lv.3 관리자',
  4: 'Lv.4 서버장',
};

const SYNTAX_TOKEN_RE = /(<[^>]+>|\[[^\]]+\])/g;

function renderHighlightedSyntax(syntax: string) {
  const parts = syntax.split(SYNTAX_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('<') && part.endsWith('>')) {
      return (
        <span key={idx} className="text-[var(--syntax-req)]">
          {part}
        </span>
      );
    }
    if (part.startsWith('[') && part.endsWith(']')) {
      return (
        <span key={idx} className="text-[var(--syntax-opt)]">
          {part}
        </span>
      );
    }
    if (idx === 0) {
      const firstSpace = part.indexOf(' ');
      if (firstSpace > 0) {
        return (
          <span key={idx}>
            <span className="font-semibold text-[var(--syntax-cmd)]">
              {part.slice(0, firstSpace)}
            </span>
            <span>{part.slice(firstSpace)}</span>
          </span>
        );
      }
      return (
        <span key={idx} className="font-semibold text-[var(--syntax-cmd)]">
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

const TARGET_PRESETS = ['@s', '@p', '@a', '@r'];

const TARGET_TOKEN_RE = /(?<!\S)(?:@[spar]|Steve)(?!\S)/g;
const COORD_TOKEN_RE =
  /(?<!\S)(?:(?:~-?\d*(?:\.\d+)?|\^-?\d*(?:\.\d+)?|-?\d+(?:\.\d+)?)\s+(?:~-?\d*(?:\.\d+)?|\^-?\d*(?:\.\d+)?|-?\d+(?:\.\d+)?)\s+(?:~-?\d*(?:\.\d+)?|\^-?\d*(?:\.\d+)?|-?\d+(?:\.\d+)?))(?!\S)/g;
const TRAILING_COUNT_RE = /(\s+)(\d{1,4})$/;

function formatForCopy(cmd: string, mode: 'game' | 'console'): string {
  const clean = cmd.trim();
  if (mode === 'console') return clean.startsWith('/') ? clean.slice(1) : clean;
  return clean.startsWith('/') ? clean : `/${clean}`;
}

function getEffectiveSyntaxForVersion(cmd: CommandEntry, version: MCVersionId): string {
  if (
    cmd.legacySyntax &&
    cmd.legacySyntaxUntil &&
    isVersionAtMost(version, cmd.legacySyntaxUntil)
  ) {
    return cmd.legacySyntax;
  }
  return cmd.syntax;
}

function getEffectiveExampleForVersion(
  ex: CommandEntry['examples'][number],
  version: MCVersionId,
): string {
  if (ex.legacyCommand && ex.legacyUntil && isVersionAtMost(version, ex.legacyUntil)) {
    return ex.legacyCommand;
  }
  return ex.command;
}

function applyQuickFill(
  cmd: string,
  commandId: string,
  target: string,
  coord: string,
  count: string,
): string {
  let out = cmd;
  const cleanTarget = target.trim();
  const cleanCoord = coord.trim();
  const cleanCount = count.trim();

  if (cleanTarget) {
    out = out.replace(TARGET_TOKEN_RE, cleanTarget);
  }
  if (cleanCoord) {
    out = out.replace(COORD_TOKEN_RE, cleanCoord);
  }
  if (
    cleanCount &&
    /^\d{1,4}$/.test(cleanCount) &&
    (commandId === 'give' || commandId === 'clear' || commandId === 'item')
  ) {
    out = out.replace(TRAILING_COUNT_RE, `$1${cleanCount}`);
  }
  return out;
}

export function CommandSearchView({
  selectedVersion,
  query,
  onQueryChange,
  selectedCommandId,
  onSelectCommand,
  bookmarks,
  notes,
  onToggleBookmark,
  onSaveNote,
  onlyBookmarks,
  onClearOnlyBookmarks,
}: CommandSearchViewProps) {
  const [category, setCategory] = useState<CommandCategory | 'all'>('all');
  const [envFilter, setEnvFilter] = useState<ExecutionEnv | 'all'>('all');
  const [hideUnsupported, setHideUnsupported] = useState(false);
  const [sortBy, setSortBy] = useState<'default' | 'name' | 'newest'>('default');
  const [copyMode, setCopyMode] = useState<'game' | 'console'>('game');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Unsaved memo drafts preserved across command switches
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  // Two-version syntax comparison state
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareVersion, setCompareVersion] = useState<MCVersionId>(() =>
    selectedVersion === '1.21.5' ? '26.4' : '1.21.5',
  );

  // Example quick-fill state
  const [quickFillOpen, setQuickFillOpen] = useState(false);
  const [fillTarget, setFillTarget] = useState('');
  const [fillCoord, setFillCoord] = useState('');
  const [fillCount, setFillCount] = useState('');

  // Mirrored official Brigadier tree state
  const [treeExpanded, setTreeExpanded] = useState(false);
  const [treeFilter, setTreeFilter] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setTreeExpanded(false);
    setTreeFilter('');
  }, [selectedCommandId]);

  // Keep compareVersion different from selectedVersion
  useEffect(() => {
    if (compareVersion === selectedVersion) {
      setCompareVersion(selectedVersion === '1.21.5' ? '26.4' : '1.21.5');
    }
  }, [selectedVersion, compareVersion]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\//, '');
    const list = COMMANDS.filter((cmd) => {
      if (onlyBookmarks && !bookmarks.includes(cmd.id)) return false;
      if (category !== 'all' && cmd.category !== category) return false;
      if (envFilter !== 'all' && !cmd.envs.includes(envFilter)) return false;
      const supported = isVersionAtLeast(selectedVersion, cmd.addedIn);
      if (hideUnsupported && !supported) return false;
      if (!q) return true;

      const haystack = [
        cmd.name,
        ...(cmd.aliases || []),
        cmd.summary,
        cmd.description || '',
        cmd.syntax,
        ...cmd.keywords,
        ...cmd.args.map((a) => `${a.name} ${a.description}`),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });

    if (sortBy === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'newest') {
      list.sort((a, b) => {
        const ordA = a.addedIn === 'older' ? 0 : VERSION_MAP[a.addedIn].order;
        const ordB = b.addedIn === 'older' ? 0 : VERSION_MAP[b.addedIn].order;
        return ordB - ordA || a.name.localeCompare(b.name);
      });
    } else {
      list.sort((a, b) => {
        const qExactA =
          q && (a.name === q || a.aliases?.includes(q)) ? 2 : q && a.name.startsWith(q) ? 1 : 0;
        const qExactB =
          q && (b.name === q || b.aliases?.includes(q)) ? 2 : q && b.name.startsWith(q) ? 1 : 0;
        if (qExactA !== qExactB) return qExactB - qExactA;
        if (Boolean(a.featured) !== Boolean(b.featured)) return a.featured ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    }

    return list;
  }, [
    query,
    category,
    envFilter,
    selectedVersion,
    hideUnsupported,
    sortBy,
    onlyBookmarks,
    bookmarks,
  ]);

  const activeCommand: CommandEntry | null = useMemo(() => {
    return filtered.find((c) => c.id === selectedCommandId) || filtered[0] || null;
  }, [filtered, selectedCommandId]);

  const savedNote = activeCommand ? notes[activeCommand.id] || '' : '';
  const noteDraft = activeCommand ? (drafts[activeCommand.id] ?? savedNote) : '';
  const isNoteDirty = activeCommand ? noteDraft !== savedNote : false;

  const quickFillCapabilities = useMemo(() => {
    if (!activeCommand) return { hasTarget: false, hasCoord: false, hasCount: false };
    const effective = activeCommand.examples.map((ex) =>
      getEffectiveExampleForVersion(ex, selectedVersion),
    );
    const hasTarget = effective.some((cmd) => {
      TARGET_TOKEN_RE.lastIndex = 0;
      return TARGET_TOKEN_RE.test(cmd);
    });
    const hasCoord = effective.some((cmd) => {
      COORD_TOKEN_RE.lastIndex = 0;
      return COORD_TOKEN_RE.test(cmd);
    });
    const hasCount =
      (activeCommand.id === 'give' ||
        activeCommand.id === 'clear' ||
        activeCommand.id === 'item') &&
      effective.some((cmd) => TRAILING_COUNT_RE.test(cmd));
    return { hasTarget, hasCoord, hasCount };
  }, [activeCommand, selectedVersion]);

  const hasAnyQuickFill =
    quickFillCapabilities.hasTarget ||
    quickFillCapabilities.hasCoord ||
    quickFillCapabilities.hasCount;
  const isQuickFillActive = Boolean(fillTarget.trim() || fillCoord.trim() || fillCount.trim());

  const scrollToDetailOnMobile = () => {
    if (window.innerWidth < 1024) {
      window.requestAnimationFrame(() => {
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const handlePickCommand = (id: string) => {
    onSelectCommand(id);
    scrollToDetailOnMobile();
  };

  const handleSelectRelated = (relId: string) => {
    const isVisible = filtered.some((c) => c.id === relId);
    if (!isVisible) {
      onQueryChange('');
      setCategory('all');
      setEnvFilter('all');
      setHideUnsupported(false);
      onClearOnlyBookmarks();
    }
    onSelectCommand(relId);
    scrollToDetailOnMobile();
  };

  const handleCopy = (raw: string, key: string) => {
    const text = formatForCopy(raw, copyMode);
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1200);
  };

  const handleCopyLink = () => {
    if (!activeCommand) return;
    const url = `${window.location.origin}${window.location.pathname}?v=${encodeURIComponent(
      selectedVersion,
    )}&cmd=${encodeURIComponent(activeCommand.id)}`;
    navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopiedKey('link');
    setTimeout(() => setCopiedKey(null), 1200);
  };

  const handleSaveCurrentNote = () => {
    if (!activeCommand) return;
    onSaveNote(activeCommand.id, noteDraft);
    setDrafts((prev) => {
      if (!(activeCommand.id in prev)) return prev;
      const next = { ...prev };
      delete next[activeCommand.id];
      return next;
    });
  };

  const handleDiscardNoteDraft = () => {
    if (!activeCommand) return;
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[activeCommand.id];
      return next;
    });
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filtered.length === 0) return;
    const idx = filtered.findIndex((c) => c.id === activeCommand?.id);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      onSelectCommand(filtered[(idx + 1) % filtered.length].id);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onSelectCommand(filtered[(idx - 1 + filtered.length) % filtered.length].id);
    } else if (e.key === 'Escape') {
      onQueryChange('');
    }
  };

  const supported = activeCommand
    ? isVersionAtLeast(selectedVersion, activeCommand.addedIn)
    : true;
  const compareSupported = activeCommand
    ? isVersionAtLeast(compareVersion, activeCommand.addedIn)
    : true;

  const currentSyntax = activeCommand
    ? getEffectiveSyntaxForVersion(activeCommand, selectedVersion)
    : '';
  const compareSyntax = activeCommand
    ? getEffectiveSyntaxForVersion(activeCommand, compareVersion)
    : '';

  const mcmetaSnap = useMemo(
    () => (activeCommand ? getMcmetaSnapshot(activeCommand.name, selectedVersion) : null),
    [activeCommand, selectedVersion],
  );

  const mcmetaDiff = useMemo(() => {
    if (!activeCommand || !compareOpen) return null;
    return diffMcmetaSnapshots(activeCommand.name, compareVersion, selectedVersion);
  }, [activeCommand, compareOpen, compareVersion, selectedVersion]);

  const filteredTreeLines = useMemo(() => {
    if (!mcmetaSnap) return [];
    const f = treeFilter.trim().toLowerCase();
    if (!f) return mcmetaSnap.usage;
    return mcmetaSnap.usage.filter((line) => line.toLowerCase().includes(f));
  }, [mcmetaSnap, treeFilter]);

  const diffChanges = useMemo(() => {
    if (!activeCommand?.versionChanges || !compareOpen) return [];
    const ordA = VERSION_MAP[selectedVersion].order;
    const ordB = VERSION_MAP[compareVersion].order;
    const minOrd = Math.min(ordA, ordB);
    const maxOrd = Math.max(ordA, ordB);
    return activeCommand.versionChanges.filter((vc) => {
      const vOrd = VERSION_MAP[vc.version]?.order;
      return vOrd !== undefined && vOrd > minOrd && vOrd <= maxOrd;
    });
  }, [activeCommand, compareOpen, selectedVersion, compareVersion]);

  const hasUnsavedMemo = (cmdId: string) =>
    cmdId in drafts && drafts[cmdId] !== (notes[cmdId] || '');

  return (
    <div className="flex flex-col gap-7">
      {/* Search Bar & Filter Bar with Clean Bottom Divider */}
      <div className="flex flex-col gap-4 border-b border-[var(--divider)] pb-6">
        <div className="flex flex-wrap items-center gap-3.5">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--text-subtle)]" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={handleListKeyDown}
              placeholder="명령어나 키워드 검색 (예: 스톱워치, 인벤, swing, execute)"
              aria-label="명령어 검색"
              className="w-full rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] py-3.5 pl-12 pr-16 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] transition-colors focus:border-[var(--accent)] focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="검색어 지우기"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <kbd
                title="Ctrl+K 또는 / 키로 바로 검색"
                className="pointer-events-none absolute right-4 top-1/2 hidden -translate-y-1/2 items-center rounded border border-[var(--divider)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-subtle)] sm:inline-flex"
              >
                /
              </kbd>
            )}
          </div>

          <select
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value as ExecutionEnv | 'all')}
            aria-label="실행 환경 필터"
            className="rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] px-4 py-3.5 text-[13.5px] text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
          >
            {(Object.keys(ENV_LABELS) as (ExecutionEnv | 'all')[]).map((k) => (
              <option key={k} value={k}>
                {ENV_LABELS[k]}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="정렬 기준"
            className="rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] px-4 py-3.5 text-[13.5px] text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="default">중요도순</option>
            <option value="name">이름순 (A-Z)</option>
            <option value="newest">최신 추가순</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(CATEGORY_LABELS) as (CommandCategory | 'all')[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-lg px-3.5 py-2 text-[13.5px] transition-colors whitespace-nowrap shrink-0 ${
                  category === cat
                    ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[13px] text-[var(--text-muted)]">
            {onlyBookmarks && (
              <button
                type="button"
                onClick={onClearOnlyBookmarks}
                className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:opacity-80 whitespace-nowrap shrink-0"
              >
                북마크 해제 <X className="h-3.5 w-3.5" />
              </button>
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 select-none whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={hideUnsupported}
                onChange={(e) => setHideUnsupported(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              <span>{selectedVersion} 미지원 숨기기</span>
            </label>
            <span className="tabular-nums text-[var(--text-subtle)]">{filtered.length}개</span>
          </div>
        </div>
      </div>

      {/* Master-Detail Split with Sticky Left List on Desktop */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[330px_minmax(0,1fr)] lg:items-start lg:gap-0">
        {/* Left: Sticky Command List */}
        <div className="flex max-h-[420px] min-h-[280px] flex-col overflow-y-auto border-b border-[var(--divider)] pb-5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-108px)] lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
          <div className="divide-y divide-[var(--divider)]">
            {filtered.length === 0 ? (
              <div className="py-16 text-center text-[14px] text-[var(--text-muted)]">
                조건에 맞는 명령어가 없습니다.
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      onQueryChange('');
                      setCategory('all');
                      setEnvFilter('all');
                      setHideUnsupported(false);
                      onClearOnlyBookmarks();
                    }}
                    className="text-[var(--accent-text)] underline-offset-4 hover:underline"
                  >
                    필터 초기화
                  </button>
                </div>
              </div>
            ) : (
              filtered.map((cmd) => {
                const isSelected = activeCommand?.id === cmd.id;
                const isSupported = isVersionAtLeast(selectedVersion, cmd.addedIn);
                const isBookmarked = bookmarks.includes(cmd.id);
                const unsaved = hasUnsavedMemo(cmd.id);
                const hasSavedMemo = Boolean(notes[cmd.id]?.trim());

                return (
                  <div
                    key={cmd.id}
                    className={`group relative flex items-start gap-2 rounded-lg px-3.5 py-3 transition-colors ${
                      isSelected ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-2.5 left-1 top-2.5 w-[2.5px] rounded-full bg-[var(--accent)]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => handlePickCommand(cmd.id)}
                      className="min-w-0 flex-1 pl-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono text-[14.5px] font-semibold ${
                            !isSupported
                              ? 'text-[var(--text-subtle)] line-through'
                              : isSelected
                                ? 'text-[var(--accent-text)]'
                                : 'text-[var(--text-primary)]'
                          }`}
                        >
                          /{cmd.name}
                        </span>
                        {cmd.addedIn !== 'older' && (
                          <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-subtle)]">
                            {cmd.addedIn}+
                          </span>
                        )}
                        {unsaved ? (
                          <span
                            title="저장되지 않은 메모 있음"
                            className="h-1.5 w-1.5 rounded-full bg-[var(--warn-text)]"
                          />
                        ) : hasSavedMemo ? (
                          <span
                            title="저장된 메모 있음"
                            className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] opacity-70"
                          />
                        ) : null}
                      </div>
                      <p className="mt-1 line-clamp-1 text-[12.5px] leading-snug text-[var(--text-muted)]">
                        {cmd.summary}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleBookmark(cmd.id)}
                      aria-label={isBookmarked ? '북마크 해제' : '북마크 저장'}
                      className={`mt-0.5 rounded p-1.5 transition-opacity ${
                        isBookmarked
                          ? 'text-[var(--accent-text)] opacity-100'
                          : 'text-[var(--text-subtle)] opacity-0 hover:text-[var(--text-primary)] group-hover:opacity-100'
                      }`}
                    >
                      <Bookmark
                        className="h-3.5 w-3.5"
                        fill={isBookmarked ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Detailed Inspector with Clean Section Dividers */}
        {activeCommand ? (
          <article ref={detailRef} className="flex scroll-mt-20 flex-col lg:pl-9">
            {/* Title Section */}
            <div className="flex flex-wrap items-start justify-between gap-5 border-b border-[var(--divider)] pb-6">
              <div>
                <h2 className="font-mono text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
                  /{activeCommand.name}
                </h2>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12.5px] text-[var(--text-muted)]">
                  <span className="rounded-md border border-[var(--divider)] bg-[var(--bg-surface)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]">
                    {CATEGORY_LABELS[activeCommand.category]}
                  </span>
                  <span>
                    {activeCommand.addedIn === 'older'
                      ? '기본 지원'
                      : `JE ${activeCommand.addedIn} 추가`}
                  </span>
                  <span aria-hidden="true" className="text-[var(--divider-strong)]">
                    ·
                  </span>
                  <span
                    className={
                      supported ? 'font-medium text-[var(--accent-text)]' : 'font-medium text-[var(--danger-text)]'
                    }
                  >
                    {supported ? `${selectedVersion} 지원` : `${selectedVersion} 미지원`}
                  </span>
                  <span aria-hidden="true" className="text-[var(--divider-strong)]">
                    ·
                  </span>
                  <span>
                    {PERMISSION_LABELS[activeCommand.permissionLevel] ?? `Lv.${activeCommand.permissionLevel}`}
                  </span>
                  <span aria-hidden="true" className="text-[var(--divider-strong)]">
                    ·
                  </span>
                  <span>
                    {activeCommand.envs.map((env) => ENV_SHORT_LABELS[env]).join(', ')}
                  </span>
                  {activeCommand.aliases && activeCommand.aliases.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-[var(--divider-strong)]">
                        ·
                      </span>
                      <span className="font-mono">
                        별칭 {activeCommand.aliases.map((a) => `/${a}`).join(', ')}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] p-1 text-[13px]">
                  <button
                    type="button"
                    onClick={() => setCopyMode('game')}
                    className={`rounded-md px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      copyMode === 'game'
                        ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    인게임
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopyMode('console')}
                    className={`rounded-md px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      copyMode === 'console'
                        ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    콘솔
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  aria-label="공유 링크 복사"
                  title="이 명령어 링크 복사"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] px-3 text-[12.5px] text-[var(--text-muted)] transition-colors hover:border-[var(--divider-strong)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'link' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {copiedKey === 'link' ? '링크 복사됨' : '링크'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleBookmark(activeCommand.id)}
                  aria-label="북마크"
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
                    bookmarks.includes(activeCommand.id)
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--divider)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Bookmark
                    className="h-4 w-4"
                    fill={bookmarks.includes(activeCommand.id) ? 'currentColor' : 'none'}
                  />
                </button>
              </div>
            </div>

            {!supported && (
              <p className="mt-7 rounded-xl bg-[var(--danger-bg)] px-5 py-3.5 text-[13.5px] leading-relaxed text-[var(--danger-text)]">
                JE {selectedVersion}에서는 지원되지 않습니다. JE {activeCommand.addedIn} 이상에서
                사용하세요.
              </p>
            )}

            {/* Dominant Hero Focus: Effective Syntax + Optional Two-Version Comparison */}
            <div className="border-b border-[var(--divider)] py-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-[12.5px] font-medium text-[var(--text-muted)]">
                  JE {selectedVersion} 문법
                </div>

                <div className="flex items-center gap-2">
                  {compareOpen && (
                    <select
                      value={compareVersion}
                      onChange={(e) => setCompareVersion(e.target.value as MCVersionId)}
                      aria-label="비교할 버전 선택"
                      className="rounded-md border border-[var(--divider)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[12px] text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
                    >
                      {MC_VERSIONS.filter((v) => v.id !== selectedVersion).map((v) => (
                        <option key={v.id} value={v.id}>
                          비교: {v.id}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => setCompareOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] transition-colors whitespace-nowrap shrink-0 ${
                      compareOpen
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--divider)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--divider-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <GitCompareArrows className="h-3.5 w-3.5" />
                    버전 비교
                  </button>
                </div>
              </div>

              {compareOpen ? (
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    <div className="rounded-xl border border-[var(--divider)] bg-[var(--bg-code)] p-5">
                      <div className="mb-2.5 flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-mono font-semibold text-[var(--accent-text)]">
                          JE {selectedVersion} (현재)
                        </span>
                        <span
                          className={
                            supported ? 'text-[var(--text-subtle)]' : 'text-[var(--danger-text)]'
                          }
                        >
                          {supported ? '지원됨' : '미지원'}
                        </span>
                      </div>
                      <code className="block break-all font-mono text-[14.5px] leading-relaxed text-[var(--text-primary)]">
                        {renderHighlightedSyntax(formatForCopy(currentSyntax, copyMode))}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(currentSyntax, 'syntax-cur')}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                      >
                        {copiedKey === 'syntax-cur' ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === 'syntax-cur' ? '복사됨' : '복사'}
                      </button>
                    </div>

                    <div className="rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] p-5">
                      <div className="mb-2.5 flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          JE {compareVersion} (비교)
                        </span>
                        <span
                          className={
                            compareSupported
                              ? 'text-[var(--text-subtle)]'
                              : 'text-[var(--danger-text)]'
                          }
                        >
                          {compareSupported ? '지원됨' : '미지원'}
                        </span>
                      </div>
                      <code
                        className={`block break-all font-mono text-[14.5px] leading-relaxed ${
                          compareSupported
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--text-subtle)] line-through'
                        }`}
                      >
                        {compareSupported
                          ? renderHighlightedSyntax(formatForCopy(compareSyntax, copyMode))
                          : formatForCopy(compareSyntax, copyMode)}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(compareSyntax, 'syntax-cmp')}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-[var(--divider)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:border-[var(--divider-strong)] hover:text-[var(--text-primary)]"
                      >
                        {copiedKey === 'syntax-cmp' ? (
                          <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === 'syntax-cmp' ? '복사됨' : '복사'}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] px-4 py-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {!supported || !compareSupported ? (
                      <span className="text-[var(--danger-text)]">
                        {activeCommand.addedIn === 'older'
                          ? '지원 상태가 다릅니다.'
                          : `이 명령어는 JE ${activeCommand.addedIn}에서 처음 추가되었습니다.`}
                      </span>
                    ) : currentSyntax !== compareSyntax ? (
                      <span className="text-[var(--warn-text)]">
                        두 버전 간 기본 문법이 다릅니다.
                      </span>
                    ) : diffChanges.length > 0 ? (
                      <span>
                        기본 문법 틀은 같지만, 선택한 두 버전 사이에 세부 변경 기록이 있습니다.
                      </span>
                    ) : (
                      <span>두 버전의 기본 문법이 같습니다.</span>
                    )}

                    {diffChanges.length > 0 && (
                      <div className="mt-2.5 divide-y divide-[var(--divider)] border-t border-[var(--divider)] pt-1">
                        {diffChanges.map((vc, i) => (
                          <div key={`${vc.version}-${i}`} className="flex gap-3 py-2 text-[12.5px]">
                            <span className="shrink-0 font-mono font-medium text-[var(--text-primary)]">
                              {vc.version}
                            </span>
                            <span className="text-[var(--text-secondary)]">{vc.note}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {mcmetaDiff &&
                      (mcmetaDiff.added.length > 0 ||
                        mcmetaDiff.removed.length > 0 ||
                        mcmetaDiff.permissionChanged) && (
                        <div className="mt-3 border-t border-[var(--divider)] pt-3 text-[12px]">
                          <div className="mb-2 font-medium text-[var(--text-muted)]">
                            공식 문법 트리 차이 ({compareVersion} → {selectedVersion})
                          </div>
                          {mcmetaDiff.permissionChanged && (
                            <p className="mb-2 text-[var(--warn-text)]">
                              권한 변경: {mcmetaDiff.fromPermission} → {mcmetaDiff.toPermission}
                            </p>
                          )}
                          <div className="max-h-48 space-y-1 overflow-y-auto font-mono text-[11.5px] leading-relaxed">
                            {mcmetaDiff.added.slice(0, 20).map((line) => (
                              <div
                                key={`add-${line}`}
                                className="break-all text-[var(--accent-text)]"
                              >
                                + /{line}
                              </div>
                            ))}
                            {mcmetaDiff.removed.slice(0, 20).map((line) => (
                              <div
                                key={`rem-${line}`}
                                className="break-all text-[var(--danger-text)]"
                              >
                                − /{line}
                              </div>
                            ))}
                            {(mcmetaDiff.added.length > 20 || mcmetaDiff.removed.length > 20) && (
                              <div className="pt-1 font-sans text-[var(--text-subtle)]">
                                추가 {mcmetaDiff.added.length}개 · 제거 {mcmetaDiff.removed.length}개 중 일부 표시
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--divider)] bg-[var(--bg-code)] px-5 py-4.5 sm:flex-nowrap">
                  <code className="min-w-0 flex-1 break-all font-mono text-[15px] leading-relaxed text-[var(--text-primary)] sm:text-[16.5px]">
                    {renderHighlightedSyntax(formatForCopy(currentSyntax, copyMode))}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(currentSyntax, 'syntax')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-[13.5px] font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                  >
                    {copiedKey === 'syntax' ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copiedKey === 'syntax' ? '복사됨' : '복사'}
                  </button>
                </div>
              )}

              <p className="mt-6 max-w-[66ch] text-[15px] leading-[1.8] text-[var(--text-secondary)]">
                {activeCommand.description || activeCommand.summary}
              </p>
            </div>

            {/* Examples with Clean Row Dividers + Optional Quick-Fill */}
            <section className="border-b border-[var(--divider)] py-8">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-[13px] font-medium text-[var(--text-muted)]">
                  바로 복사하는 예제
                </h3>

                {hasAnyQuickFill && (
                  <div className="flex items-center gap-2">
                    {isQuickFillActive && (
                      <button
                        type="button"
                        onClick={() => {
                          setFillTarget('');
                          setFillCoord('');
                          setFillCount('');
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        원래대로
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setQuickFillOpen((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] transition-colors whitespace-nowrap shrink-0 ${
                        quickFillOpen || isQuickFillActive
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--divider)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--divider-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      빠른 치환
                    </button>
                  </div>
                )}
              </div>

              {hasAnyQuickFill && quickFillOpen && (
                <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] p-4 sm:grid-cols-3">
                  {quickFillCapabilities.hasTarget && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[12px] text-[var(--text-muted)]">대상 바꾸기</label>
                      <input
                        type="text"
                        value={fillTarget}
                        onChange={(e) => setFillTarget(e.target.value)}
                        placeholder="예: @a 또는 닉네임"
                        className="rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <div className="flex items-center gap-1">
                        {TARGET_PRESETS.map((sel) => (
                          <button
                            key={sel}
                            type="button"
                            onClick={() => setFillTarget((cur) => (cur === sel ? '' : sel))}
                            className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition-colors ${
                              fillTarget === sel
                                ? 'bg-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {sel}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {quickFillCapabilities.hasCoord && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[12px] text-[var(--text-muted)]">좌표 바꾸기</label>
                      <input
                        type="text"
                        value={fillCoord}
                        onChange={(e) => setFillCoord(e.target.value)}
                        placeholder="예: 100 64 -20"
                        className="rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <div className="flex items-center gap-1">
                        {['~ ~ ~', '^ ^ ^3'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setFillCoord((cur) => (cur === preset ? '' : preset))}
                            className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition-colors ${
                              fillCoord === preset
                                ? 'bg-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {quickFillCapabilities.hasCount && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[12px] text-[var(--text-muted)]">수량 바꾸기</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fillCount}
                        onChange={(e) =>
                          setFillCount(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="예: 16"
                        className="rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <div className="flex items-center gap-1">
                        {['1', '16', '64'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setFillCount((cur) => (cur === preset ? '' : preset))}
                            className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition-colors ${
                              fillCount === preset
                                ? 'bg-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="divide-y divide-[var(--divider)] rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)]">
                {activeCommand.examples.map((ex, idx) => {
                  const baseCmd = getEffectiveExampleForVersion(ex, selectedVersion);
                  const filledCmd = applyQuickFill(
                    baseCmd,
                    activeCommand.id,
                    fillTarget,
                    fillCoord,
                    fillCount,
                  );
                  const wasModified = filledCmd !== baseCmd;
                  const cmdText = formatForCopy(filledCmd, copyMode);
                  const isCopied = copiedKey === `ex-${idx}`;
                  return (
                    <div
                      key={`${ex.label}-${idx}`}
                      className="flex items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-[var(--bg-surface-hover)]/60"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] text-[var(--text-muted)]">{ex.label}</div>
                        <code
                          className={`mt-1.5 block break-all font-mono text-[13.5px] leading-relaxed ${
                            wasModified
                              ? 'text-[var(--accent-text)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {cmdText}
                        </code>
                        {ex.note && (
                          <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--warn-text)]">
                            {ex.note}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(filledCmd, `ex-${idx}`)}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {isCopied ? '복사됨' : '복사'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Arguments with Subtle Horizontal Dividers */}
            {activeCommand.args.length > 0 && (
              <section className="border-b border-[var(--divider)] py-8">
                <h3 className="mb-4 text-[13px] font-medium text-[var(--text-muted)]">
                  인자 안내
                </h3>
                <div className="divide-y divide-[var(--divider)]">
                  {activeCommand.args.map((arg) => (
                    <div
                      key={arg.name}
                      className="grid grid-cols-1 gap-1.5 py-3.5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6"
                    >
                      <div>
                        <span className="font-mono text-[13.5px] font-medium text-[var(--text-primary)]">
                          {arg.name}
                        </span>
                        <span className="ml-2 text-[12px] text-[var(--text-subtle)]">
                          {arg.required ? '필수' : '선택'}
                        </span>
                      </div>
                      <div className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                        {arg.description}
                        <span className="ml-2 font-mono text-[12px] text-[var(--text-subtle)]">
                          ({arg.type})
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Official Mirrored Brigadier Tree (misode/mcmeta) */}
            {mcmetaSnap && mcmetaSnap.usage.length > 0 && (
              <section className="border-b border-[var(--divider)] py-8">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <h3 className="text-[13px] font-medium text-[var(--text-muted)]">
                      공식 문법 트리 (JE {selectedVersion})
                    </h3>
                    <span className="font-mono text-[12px] text-[var(--text-subtle)]">
                      {mcmetaSnap.usage.length}개 분기
                      {mcmetaSnap.truncated ? '+' : ''}
                    </span>
                    {mcmetaSnap.permission !== 'unknown' && (
                      <span className="text-[12px] text-[var(--text-subtle)]">
                        · 권한: {mcmetaSnap.permissionLabel}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[var(--text-subtle)]">
                    {MCMETA_INFO.source} ({MCMETA_INFO.syncedAt})
                  </span>
                </div>

                {mcmetaSnap.usage.length > 10 && (
                  <div className="mb-3">
                    <input
                      type="text"
                      value={treeFilter}
                      onChange={(e) => {
                        setTreeFilter(e.target.value);
                        if (!treeExpanded) setTreeExpanded(true);
                      }}
                      placeholder="서브명령어·인자 필터 (예: store, keep_inventory)"
                      aria-label="공식 문법 트리 필터"
                      className="w-full rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3.5 py-2 font-mono text-[12.5px] text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none sm:max-w-sm"
                    />
                  </div>
                )}

                <div className="divide-y divide-[var(--divider)] rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)]">
                  {(treeExpanded || treeFilter.trim()
                    ? filteredTreeLines
                    : filteredTreeLines.slice(0, 8)
                  ).map((line, idx) => {
                    const formatted = formatForCopy(line, copyMode);
                    const key = `tree-${idx}`;
                    const isCopied = copiedKey === key;
                    return (
                      <div
                        key={`${line}-${idx}`}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]/60"
                      >
                        <code className="min-w-0 flex-1 break-all font-mono text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                          {formatted}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy(line, key)}
                          aria-label="문법 복사"
                          className="inline-flex shrink-0 items-center rounded p-1.5 text-[var(--text-subtle)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                  {filteredTreeLines.length === 0 && (
                    <div className="px-4 py-6 text-center text-[13px] text-[var(--text-muted)]">
                      필터와 일치하는 공식 문법 분기가 없습니다.
                    </div>
                  )}
                </div>

                {!treeFilter.trim() && mcmetaSnap.usage.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setTreeExpanded((v) => !v)}
                    className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--accent-text)] hover:opacity-80"
                  >
                    {treeExpanded ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        접기
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        전체 {mcmetaSnap.usage.length}개 분기 보기
                      </>
                    )}
                  </button>
                )}
              </section>
            )}

            {/* Practical Notes */}
            {(activeCommand.commandBlockTip || activeCommand.consoleNote) && (
              <section className="flex flex-col gap-3.5 border-b border-[var(--divider)] py-8 text-[13.5px] leading-[1.75] text-[var(--text-secondary)]">
                {activeCommand.commandBlockTip && (
                  <p className="max-w-[66ch]">
                    <span className="mr-2.5 font-semibold text-[var(--text-primary)]">
                      커맨드 블록
                    </span>
                    {activeCommand.commandBlockTip}
                  </p>
                )}
                {activeCommand.consoleNote && (
                  <p className="max-w-[66ch]">
                    <span className="mr-2.5 font-semibold text-[var(--text-primary)]">
                      서버 콘솔
                    </span>
                    {activeCommand.consoleNote}
                  </p>
                )}
              </section>
            )}

            {/* Version History */}
            {activeCommand.versionChanges && activeCommand.versionChanges.length > 0 && (
              <section className="border-b border-[var(--divider)] py-8">
                <h3 className="mb-4 text-[13px] font-medium text-[var(--text-muted)]">
                  최근 버전 변경 기록
                </h3>
                <div className="divide-y divide-[var(--divider)]">
                  {activeCommand.versionChanges.map((vc, idx) => (
                    <div
                      key={`${vc.version}-${idx}`}
                      className="flex flex-wrap items-baseline gap-x-5 gap-y-1 py-3 text-[13.5px] leading-relaxed"
                    >
                      <span className="w-16 shrink-0 font-mono font-medium text-[var(--text-primary)]">
                        {vc.version}
                      </span>
                      <span className="text-[var(--text-secondary)]">{vc.note}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Personal Memo (Preserves unsaved drafts & warns when dirty) */}
            <section className="border-b border-[var(--divider)] py-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-[13px] font-medium text-[var(--text-muted)]">
                    내 메모 (북마크 함께 저장)
                  </h3>
                  {isNoteDirty && (
                    <span className="text-[12px] font-medium text-[var(--warn-text)]">
                      저장되지 않음
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11.5px] tabular-nums text-[var(--text-subtle)]">
                  {noteDraft.length}/{MAX_NOTE_LEN}
                </span>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <textarea
                  value={noteDraft}
                  onChange={(e) => {
                    const value = e.target.value.slice(0, MAX_NOTE_LEN);
                    setDrafts((prev) => ({ ...prev, [activeCommand.id]: value }));
                  }}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && isNoteDirty) {
                      e.preventDefault();
                      handleSaveCurrentNote();
                    }
                  }}
                  rows={2}
                  placeholder="자주 쓰는 좌표, 서버 규칙 등 개인 메모를 남겨두세요. (Ctrl+Enter 저장)"
                  className="flex-1 resize-none rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-4 py-3 text-[13.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none"
                />
                <div className="flex flex-row gap-2 sm:flex-col">
                  <button
                    type="button"
                    onClick={handleSaveCurrentNote}
                    className={`rounded-lg px-4 py-2.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isNoteDirty
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
                        : 'border border-[var(--divider)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]'
                    }`}
                  >
                    메모 저장
                  </button>
                  {isNoteDirty && (
                    <button
                      type="button"
                      onClick={handleDiscardNoteDraft}
                      className="rounded-lg px-3 py-1.5 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                    >
                      되돌리기
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Related Commands (Always resets conflicting filters) */}
            {activeCommand.related && activeCommand.related.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 pt-8 text-[13px]">
                <span className="text-[var(--text-muted)]">함께 보기</span>
                {activeCommand.related.map((relId) => {
                  const target = COMMANDS.find((c) => c.id === relId);
                  if (!target) return null;
                  return (
                    <button
                      key={relId}
                      type="button"
                      onClick={() => handleSelectRelated(target.id)}
                      className="rounded-md border border-[var(--divider)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)] whitespace-nowrap shrink-0"
                    >
                      /{target.name}
                    </button>
                  );
                })}
              </div>
            )}
          </article>
        ) : (
          <div className="p-16 text-center text-[15px] text-[var(--text-muted)] lg:pl-10">
            왼쪽 목록에서 명령어를 선택하세요.
          </div>
        )}
      </div>
    </div>
  );
}
