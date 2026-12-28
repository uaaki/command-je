import { useMemo, useState } from 'react';
import { Check, Copy, Search, X } from 'lucide-react';
import { GAMERULES, VERSION_MAP } from '../data/versionRegistry';
import { MCVersionId } from '../types/commands';

interface GameruleTableViewProps {
  selectedVersion: MCVersionId;
}

export function GameruleTableView({ selectedVersion }: GameruleTableViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | 'inverted' | 'world' | 'player' | 'mob' | 'command' | 'drop'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const versionMeta = VERSION_MAP[selectedVersion];
  const usesSnake = versionMeta.usesSnakeCaseGamerules;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMERULES.filter((gr) => {
      if (category === 'inverted' && !gr.invertedFromOld) return false;
      if (category !== 'all' && category !== 'inverted' && gr.category !== category) return false;
      if (!q) return true;
      return (
        gr.newId.toLowerCase().includes(q) ||
        gr.oldId.toLowerCase().includes(q) ||
        gr.description.toLowerCase().includes(q) ||
        gr.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  const copyCommand = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1200);
  };

  return (
    <div className="flex flex-col gap-9">
      <div className="flex flex-col gap-5 border-b border-[var(--divider)] pb-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="relative min-w-[260px] flex-1 max-w-xl">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--text-subtle)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="게임룰 검색 (예: 인벤, 습격, keep, fire)"
              className="w-full rounded-xl border border-[var(--divider)] bg-[var(--bg-surface)] py-3.5 pl-12 pr-12 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="검색어 지우기"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <p className="text-[13.5px] text-[var(--text-muted)]">
            <span className="font-mono font-medium text-[var(--text-primary)]">JE {selectedVersion}</span>
            <span aria-hidden="true" className="mx-2 text-[var(--divider-strong)]">|</span>
            {usesSnake ? 'snake_case 사용' : 'camelCase 사용'}
            <span aria-hidden="true" className="mx-2 text-[var(--divider-strong)]">|</span>
            <span className="tabular-nums">{filtered.length}개</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', '전체'],
                ['inverted', '반전 주의'],
                ['world', '월드'],
                ['player', '플레이어'],
                ['mob', '몹'],
                ['command', '커맨드'],
                ['drop', '드롭'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategory(key)}
                className={`rounded-lg px-3.5 py-2 text-[13.5px] transition-colors whitespace-nowrap shrink-0 ${
                  category === key
                    ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <p className="text-[12.5px] text-[var(--text-muted)]">
            1.21.11부터 <code className="font-mono text-[var(--text-secondary)]">snake_case</code> 전환 ·{' '}
            <span className="text-[var(--warn-text)]">반전 주의</span>는 참/거짓 의미가 반대인 규칙
          </p>
        </div>
      </div>

      {/* Clean Divided Gamerule Table */}
      <div className="overflow-x-auto rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)]">
        <table className="w-full min-w-[780px] text-left">
          <thead>
            <tr className="border-b border-[var(--divider)] bg-[var(--bg-strip)] text-[12.5px] font-medium text-[var(--text-muted)]">
              <th className="px-6 py-3.5">
                <span>1.21.11 ~ 26.4</span>
                {usesSnake && (
                  <span className="ml-2 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
                    현재 {selectedVersion}
                  </span>
                )}
              </th>
              <th className="px-6 py-3.5">
                <span>1.21.5 ~ 1.21.10</span>
                {!usesSnake && (
                  <span className="ml-2 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
                    현재 {selectedVersion}
                  </span>
                )}
              </th>
              <th className="px-6 py-3.5">기본값</th>
              <th className="px-6 py-3.5">설명</th>
              <th className="px-6 py-3.5 text-right">복사</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--divider)]">
            {filtered.map((gr) => {
              const activeName = usesSnake ? gr.newId : gr.oldId;
              const sampleVal =
                gr.type === 'boolean'
                  ? String(!gr.defaultValue)
                  : String(gr.defaultValue);
              const copyText = `/gamerule ${activeName} ${sampleVal}`;
              const isCopied = copiedId === gr.newId;

              return (
                <tr
                  key={gr.newId}
                  className="transition-colors hover:bg-[var(--bg-surface-hover)]"
                >
                  <td
                    className={`px-6 py-4.5 font-mono text-[14px] ${
                      usesSnake
                        ? 'font-semibold text-[var(--accent-text)]'
                        : 'text-[var(--text-subtle)]'
                    }`}
                  >
                    {gr.newId}
                    {gr.invertedFromOld && (
                      <span className="ml-2.5 inline-block rounded bg-[var(--warn-bg)] px-1.5 py-0.5 font-sans text-[11px] font-medium text-[var(--warn-text)]">
                        반전 주의
                      </span>
                    )}
                  </td>
                  <td
                    className={`px-6 py-4.5 font-mono text-[13.5px] ${
                      !usesSnake
                        ? 'font-semibold text-[var(--accent-text)]'
                        : 'text-[var(--text-subtle)]'
                    }`}
                  >
                    {gr.oldId}
                  </td>
                  <td className="px-6 py-4.5 font-mono text-[13px] tabular-nums text-[var(--text-muted)]">
                    <span>{String(gr.defaultValue)}</span>
                    <span className="ml-1.5 text-[11px] text-[var(--text-subtle)]">
                      {gr.type === 'boolean' ? 'bool' : 'int'}
                    </span>
                  </td>
                  <td className="px-6 py-5 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                    {gr.description}
                    {gr.note && (
                      <div className="mt-1 text-[12.5px] text-[var(--warn-text)]">
                        {gr.note}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-5 text-right">
                    <button
                      type="button"
                      onClick={() => copyCommand(copyText, gr.newId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                    >
                      {isCopied ? (
                        <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {isCopied ? '복사됨' : '복사'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-16 text-center text-[15px] text-[var(--text-muted)]">
                  검색 결과가 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
