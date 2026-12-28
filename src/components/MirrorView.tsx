import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { COMMANDS } from '../data/commands';
import {
  MCMETA_INFO,
  McmetaCommandSnapshot,
  getMcmetaCommandNames,
  getMcmetaSnapshot,
  parseLiveMcmetaTree,
} from '../data/mcmetaMirror';
import { MCVersionId } from '../types/commands';

interface MirrorViewProps {
  selectedVersion: MCVersionId;
  initialCommand?: string | null;
  onJumpToCuratedCommand: (cmdId: string) => void;
}

const CURATED_IDS = new Set(COMMANDS.map((c) => c.id));

export function MirrorView({
  selectedVersion,
  initialCommand,
  onJumpToCuratedCommand,
}: MirrorViewProps) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'curated' | 'mirror_only'>('all');
  const [selectedName, setSelectedName] = useState<string>(initialCommand || 'execute');
  const [branchFilter, setBranchFilter] = useState('');
  const [copyMode, setCopyMode] = useState<'game' | 'console'>('game');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Optional live fetch from GitHub misode/mcmeta raw JSON
  const [liveMap, setLiveMap] = useState<
    Partial<Record<MCVersionId, Record<string, McmetaCommandSnapshot>>>
  >({});
  const [liveStatus, setLiveStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [liveMessage, setLiveMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialCommand) {
      setSelectedName(initialCommand);
    }
  }, [initialCommand]);

  useEffect(() => {
    setBranchFilter('');
    setLiveStatus(liveMap[selectedVersion] ? 'loaded' : 'idle');
    setLiveMessage(null);
  }, [selectedVersion, liveMap]);

  const activeLiveSnapshots = liveMap[selectedVersion];

  const allCommandNames = useMemo(() => {
    if (activeLiveSnapshots) {
      return Object.keys(activeLiveSnapshots).sort((a, b) => a.localeCompare(b));
    }
    return getMcmetaCommandNames(selectedVersion);
  }, [activeLiveSnapshots, selectedVersion]);

  const filteredNames = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\//, '');
    return allCommandNames.filter((name) => {
      const isCurated = CURATED_IDS.has(name);
      if (filterMode === 'curated' && !isCurated) return false;
      if (filterMode === 'mirror_only' && isCurated) return false;
      if (!q) return true;
      return name.toLowerCase().includes(q);
    });
  }, [allCommandNames, filterMode, query]);

  const effectiveName = filteredNames.includes(selectedName)
    ? selectedName
    : filteredNames[0] || null;

  const activeSnapshot: McmetaCommandSnapshot | null = useMemo(() => {
    if (!effectiveName) return null;
    if (activeLiveSnapshots) {
      return activeLiveSnapshots[effectiveName] || null;
    }
    return getMcmetaSnapshot(effectiveName, selectedVersion);
  }, [effectiveName, activeLiveSnapshots, selectedVersion]);

  const filteredBranches = useMemo(() => {
    if (!activeSnapshot) return [];
    const f = branchFilter.trim().toLowerCase();
    if (!f) return activeSnapshot.usage;
    return activeSnapshot.usage.filter((line) => line.toLowerCase().includes(f));
  }, [activeSnapshot, branchFilter]);

  const handleFetchLiveMirror = async () => {
    setLiveStatus('loading');
    setLiveMessage(null);
    const url = `https://raw.githubusercontent.com/misode/mcmeta/${selectedVersion}-summary/commands/data.json`;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const parsed = parseLiveMcmetaTree(selectedVersion, json);
      setLiveMap((prev) => ({ ...prev, [selectedVersion]: parsed }));
      setLiveStatus('loaded');
      setLiveMessage(
        `GitHub 실시간 미러 불러오기 완료 (${Object.keys(parsed).length}개 명령어)`,
      );
    } catch {
      setLiveStatus('error');
      setLiveMessage('실시간 미러 연결 실패 — 내장 스냅샷을 표시합니다.');
    }
  };

  const formatLine = (line: string) => {
    const clean = line.trim();
    return copyMode === 'console'
      ? clean.replace(/^\//, '')
      : clean.startsWith('/')
        ? clean
        : `/${clean}`;
  };

  const handleCopy = (line: string, key: string) => {
    navigator.clipboard?.writeText(formatLine(line)).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1200);
  };

  return (
    <div className="flex flex-col gap-7">
      {/* Top Mirror Status & Controls */}
      <div className="flex flex-col gap-4 border-b border-[var(--divider)] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              공식 명령어 미러 (JE {selectedVersion})
            </h2>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              출처: <code className="font-mono text-[var(--text-secondary)]">{MCMETA_INFO.source}</code> ·{' '}
              {activeLiveSnapshots ? (
                <span className="text-[var(--accent-text)]">실시간 GitHub 미러 사용 중</span>
              ) : (
                <span>내장 스냅샷 ({MCMETA_INFO.syncedAt})</span>
              )}{' '}
              · 전체 <span className="tabular-nums font-mono">{allCommandNames.length}</span>개 명령어
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleFetchLiveMirror}
              disabled={liveStatus === 'loading'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] px-3.5 py-2 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${liveStatus === 'loading' ? 'animate-spin' : ''}`}
              />
              {liveStatus === 'loading' ? '불러오는 중...' : '실시간 GitHub 미러 확인'}
            </button>
          </div>
        </div>

        {liveMessage && (
          <p
            className={`text-[12.5px] ${
              liveStatus === 'error' ? 'text-[var(--warn-text)]' : 'text-[var(--accent-text)]'
            }`}
          >
            {liveMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="공식 명령어 이름 검색 (예: tick, ride, dialog)"
              className="w-full rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] py-2.5 pl-10 pr-10 font-mono text-[13.5px] text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="검색어 지우기"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `전체 (${allCommandNames.length})`],
                ['curated', '해설 있음'],
                ['mirror_only', '미러 전용'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterMode(id)}
                className={`rounded-lg px-3 py-1.5 text-[13px] transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === id
                    ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Master-Detail Mirror Explorer */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start lg:gap-0">
        {/* Left: All Official Commands */}
        <div className="flex max-h-[380px] min-h-[260px] flex-col overflow-y-auto border-b border-[var(--divider)] pb-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-108px)] lg:border-b-0 lg:border-r lg:pb-0 lg:pr-5">
          <div className="divide-y divide-[var(--divider)]">
            {filteredNames.map((name) => {
              const active = effectiveName === name;
              const isCurated = CURATED_IDS.has(name);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSelectedName(name)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'bg-[var(--bg-active)] text-[var(--accent-text)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <span className="font-mono text-[13.5px] font-medium">/{name}</span>
                  {isCurated && (
                    <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                      해설
                    </span>
                  )}
                </button>
              );
            })}
            {filteredNames.length === 0 && (
              <div className="py-12 text-center text-[13.5px] text-[var(--text-muted)]">
                일치하는 공식 명령어가 없습니다.
              </div>
            )}
          </div>
        </div>

        {/* Right: Brigadier Usage Tree */}
        {activeSnapshot ? (
          <div className="flex flex-col lg:pl-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--divider)] pb-5">
              <div>
                <h3 className="font-mono text-2xl font-bold text-[var(--text-primary)]">
                  /{activeSnapshot.commandName}
                </h3>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[var(--text-muted)]">
                  <span>권한: {activeSnapshot.permissionLabel}</span>
                  <span aria-hidden="true" className="text-[var(--divider-strong)]">·</span>
                  <span className="font-mono">
                    {activeSnapshot.usage.length}개 문법 분기
                    {activeSnapshot.truncated ? '+' : ''}
                  </span>
                  {activeSnapshot.redirect && (
                    <>
                      <span aria-hidden="true" className="text-[var(--divider-strong)]">·</span>
                      <span className="font-mono text-[var(--accent-text)]">
                        별칭 → /{activeSnapshot.redirect}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="flex items-center rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] p-1 text-[12.5px]">
                  <button
                    type="button"
                    onClick={() => setCopyMode('game')}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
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
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      copyMode === 'console'
                        ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    콘솔
                  </button>
                </div>

                {CURATED_IDS.has(activeSnapshot.commandName) && (
                  <button
                    type="button"
                    onClick={() => onJumpToCuratedCommand(activeSnapshot.commandName)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--accent-text)] transition-colors hover:border-[var(--accent)] whitespace-nowrap shrink-0"
                  >
                    한글 해설 보기
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {activeSnapshot.usage.length > 8 && (
              <div className="mt-5">
                <input
                  type="text"
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  placeholder="문법 분기 필터 (예: store, run, @s)"
                  className="w-full max-w-sm rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] px-3.5 py-2 font-mono text-[12.5px] text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}

            <div className="mt-4 divide-y divide-[var(--divider)] rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)]">
              {filteredBranches.map((line, idx) => {
                const key = `m-${idx}`;
                const isCopied = copiedKey === key;
                return (
                  <div
                    key={`${line}-${idx}`}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]/60"
                  >
                    <code className="min-w-0 flex-1 break-all font-mono text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      {formatLine(line)}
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
              {filteredBranches.length === 0 && (
                <div className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">
                  표시할 문법 분기가 없습니다.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-12 text-center text-[14px] text-[var(--text-muted)] lg:pl-8">
            왼쪽 목록에서 명령어를 선택하세요.
          </div>
        )}
      </div>
    </div>
  );
}
