import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, GitCompareArrows } from 'lucide-react';
import { COMMANDS } from '../data/commands';
import { diffVersionCommands } from '../data/mcmetaMirror';
import { MC_VERSIONS, VERSION_MAP } from '../data/versionRegistry';
import { MCVersionId } from '../types/commands';

interface ChangelogViewProps {
  selectedVersion: MCVersionId;
  onJumpToVersion: (v: MCVersionId) => void;
  onJumpToCommand: (cmdId: string, v: MCVersionId) => void;
  onOpenMirrorCommand: (cmdName: string, v: MCVersionId) => void;
}

const CURATED_CMD_IDS = new Set(COMMANDS.map((c) => c.id));

function getDefaultBaseVersion(target: MCVersionId): MCVersionId {
  const idx = MC_VERSIONS.findIndex((v) => v.id === target);
  if (idx >= 0 && idx + 1 < MC_VERSIONS.length) {
    return MC_VERSIONS[idx + 1].id;
  }
  return '1.21.5';
}

export function ChangelogView({
  selectedVersion,
  onJumpToVersion,
  onJumpToCommand,
  onOpenMirrorCommand,
}: ChangelogViewProps) {
  const [fromVersion, setFromVersion] = useState<MCVersionId>(() =>
    getDefaultBaseVersion(selectedVersion),
  );
  const [toVersion, setToVersion] = useState<MCVersionId>(selectedVersion);
  const [expandedCmd, setExpandedCmd] = useState<string | null>(null);

  const versionDiff = useMemo(
    () => diffVersionCommands(fromVersion, toVersion),
    [fromVersion, toVersion],
  );

  // Precompute adjacent version diff counts for each timeline entry
  const timelineStats = useMemo(() => {
    const map = new Map<MCVersionId, { added: number; modified: number; removed: number }>();
    for (let i = 0; i < MC_VERSIONS.length - 1; i++) {
      const cur = MC_VERSIONS[i].id;
      const prev = MC_VERSIONS[i + 1].id;
      const d = diffVersionCommands(prev, cur);
      map.set(cur, {
        added: d.addedCommands.length,
        modified: d.modifiedCommands.length,
        removed: d.removedCommands.length,
      });
    }
    return map;
  }, []);

  const handleOpenCommand = (cmdName: string, ver: MCVersionId) => {
    if (CURATED_CMD_IDS.has(cmdName)) {
      onJumpToCommand(cmdName, ver);
    } else {
      onOpenMirrorCommand(cmdName, ver);
    }
  };

  return (
    <div className="flex flex-col gap-9">
      <div className="max-w-[68ch] border-b border-[var(--divider)] pb-6">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          업데이트별 명령어 변경점 정리
        </h2>
        <p className="mt-2 text-[14.5px] leading-[1.75] text-[var(--text-muted)]">
          공식 <code className="font-mono text-[var(--text-secondary)]">misode/mcmeta</code> 명령어
          트리 기반 버전 간 자동 비교와 26.4 ~ 1.21.5 릴리즈별 주요 변경점을 확인하세요.
        </p>
      </div>

      {/* Interactive Version-to-Version Official Diff Comparator */}
      <section className="rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--divider)] pb-5">
          <div className="flex items-center gap-2.5">
            <GitCompareArrows className="h-4 w-4 text-[var(--accent-text)]" />
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              두 버전 간 공식 명령어 비교
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <select
              value={fromVersion}
              onChange={(e) => {
                setFromVersion(e.target.value as MCVersionId);
                setExpandedCmd(null);
              }}
              aria-label="기준 버전"
              className="rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            >
              {MC_VERSIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  기준: JE {v.id}
                </option>
              ))}
            </select>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--text-subtle)]" />
            <select
              value={toVersion}
              onChange={(e) => {
                setToVersion(e.target.value as MCVersionId);
                setExpandedCmd(null);
              }}
              aria-label="대상 버전"
              className="rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            >
              {MC_VERSIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  대상: JE {v.id}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Summary Counters */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-4 py-3">
            <div className="text-[12px] text-[var(--text-muted)]">추가된 명령어</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--accent-text)]">
              +{versionDiff.addedCommands.length}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-4 py-3">
            <div className="text-[12px] text-[var(--text-muted)]">문법/권한 변경</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--warn-text)]">
              ~{versionDiff.modifiedCommands.length}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-4 py-3">
            <div className="text-[12px] text-[var(--text-muted)]">제거된 명령어</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--danger-text)]">
              -{versionDiff.removedCommands.length}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-4 py-3">
            <div className="text-[12px] text-[var(--text-muted)]">변경 없음</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--text-secondary)]">
              {versionDiff.unchangedCount}
            </div>
          </div>
        </div>

        {fromVersion === toVersion ? (
          <p className="mt-5 text-[13.5px] text-[var(--text-muted)]">
            서로 다른 두 버전을 선택하면 명령어 트리 변경점을 비교합니다.
          </p>
        ) : (
          <div className="mt-6 flex flex-col gap-6">
            {/* Added Commands */}
            {versionDiff.addedCommands.length > 0 && (
              <div>
                <h4 className="mb-2.5 text-[12.5px] font-medium text-[var(--text-muted)]">
                  추가된 명령어 ({versionDiff.addedCommands.length})
                </h4>
                <div className="flex flex-wrap gap-2">
                  {versionDiff.addedCommands.map((item) => (
                    <button
                      key={`diff-add-${item.commandName}`}
                      type="button"
                      onClick={() => handleOpenCommand(item.commandName, toVersion)}
                      title={`${item.permissionLabel} · ${item.usageCount}개 분기`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 font-mono text-[13px] text-[var(--accent-text)] transition-opacity hover:opacity-80"
                    >
                      <span>+ /{item.commandName}</span>
                      <span className="text-[11px] opacity-75">({item.usageCount})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Removed Commands */}
            {versionDiff.removedCommands.length > 0 && (
              <div>
                <h4 className="mb-2.5 text-[12.5px] font-medium text-[var(--text-muted)]">
                  제거된 명령어 ({versionDiff.removedCommands.length})
                </h4>
                <div className="flex flex-wrap gap-2">
                  {versionDiff.removedCommands.map((item) => (
                    <button
                      key={`diff-rem-${item.commandName}`}
                      type="button"
                      onClick={() => handleOpenCommand(item.commandName, fromVersion)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3 py-1.5 font-mono text-[13px] text-[var(--danger-text)] transition-opacity hover:opacity-80"
                    >
                      - /{item.commandName}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Modified Commands with Expandable Syntax Diff */}
            {versionDiff.modifiedCommands.length > 0 && (
              <div>
                <h4 className="mb-2.5 text-[12.5px] font-medium text-[var(--text-muted)]">
                  문법·권한이 바뀐 명령어 ({versionDiff.modifiedCommands.length})
                </h4>
                <div className="divide-y divide-[var(--divider)] rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)]">
                  {versionDiff.modifiedCommands.map((item) => {
                    const isOpen = expandedCmd === item.commandName;
                    return (
                      <div key={`diff-mod-${item.commandName}`}>
                        <div className="flex items-center justify-between gap-3 px-4 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCmd(isOpen ? null : item.commandName)
                            }
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <span className="font-mono text-[14px] font-semibold text-[var(--text-primary)]">
                              /{item.commandName}
                            </span>
                            <span className="flex flex-wrap items-center gap-2 font-mono text-[11.5px]">
                              {item.added.length > 0 && (
                                <span className="text-[var(--accent-text)]">
                                  +{item.added.length}
                                </span>
                              )}
                              {item.removed.length > 0 && (
                                <span className="text-[var(--danger-text)]">
                                  -{item.removed.length}
                                </span>
                              )}
                              {item.permissionChanged && (
                                <span className="font-sans text-[var(--warn-text)]">
                                  권한 변경
                                </span>
                              )}
                            </span>
                            {isOpen ? (
                              <ChevronUp className="ml-auto h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                            ) : (
                              <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenCommand(item.commandName, toVersion)}
                            className="rounded-md border border-[var(--divider)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                          >
                            자세히
                          </button>
                        </div>

                        {isOpen && (
                          <div className="border-t border-[var(--divider)] bg-[var(--bg-code)] px-4 py-3.5 text-[12px]">
                            {item.permissionChanged && (
                              <p className="mb-2 text-[var(--warn-text)]">
                                권한 변경: {item.fromPermission} → {item.toPermission}
                              </p>
                            )}
                            <div className="max-h-56 space-y-1 overflow-y-auto font-mono text-[12px] leading-relaxed">
                              {item.added.slice(0, 30).map((line) => (
                                <div
                                  key={`a-${line}`}
                                  className="break-all text-[var(--accent-text)]"
                                >
                                  + /{line}
                                </div>
                              ))}
                              {item.removed.slice(0, 30).map((line) => (
                                <div
                                  key={`r-${line}`}
                                  className="break-all text-[var(--danger-text)]"
                                >
                                  - /{line}
                                </div>
                              ))}
                              {(item.added.length > 30 || item.removed.length > 30) && (
                                <div className="pt-1 font-sans text-[var(--text-subtle)]">
                                  추가 {item.added.length}개 · 제거 {item.removed.length}개 중 일부 표시
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {versionDiff.addedCommands.length === 0 &&
              versionDiff.removedCommands.length === 0 &&
              versionDiff.modifiedCommands.length === 0 && (
                <p className="text-[13.5px] text-[var(--text-muted)]">
                  JE {VERSION_MAP[fromVersion].id}와 JE {VERSION_MAP[toVersion].id} 사이의 공식 명령어 트리 차이가 없습니다.
                </p>
              )}
          </div>
        )}
      </section>

      {/* Version Timeline */}
      <div className="relative flex flex-col gap-5 pl-6 sm:pl-8">
        <div
          aria-hidden="true"
          className="absolute bottom-4 left-[7px] top-4 w-px bg-[var(--divider)] sm:left-[9px]"
        />

        {MC_VERSIONS.map((ver) => {
          const isCurrent = ver.id === selectedVersion;
          const stats = timelineStats.get(ver.id);
          return (
            <section
              key={ver.id}
              className={`relative rounded-2xl border p-6 transition-colors sm:p-8 ${
                isCurrent
                  ? 'border-[var(--accent)]/50 bg-[var(--bg-active)]/55'
                  : 'border-[var(--divider)] bg-[var(--bg-surface)]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute -left-[22px] top-8 h-2.5 w-2.5 rounded-full border-2 sm:-left-[28px] ${
                  isCurrent
                    ? 'border-[var(--accent)] bg-[var(--accent)]'
                    : 'border-[var(--divider-strong)] bg-[var(--bg-canvas)]'
                }`}
              />

              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <div className="flex flex-wrap items-baseline gap-3">
                  <h3 className="font-mono text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
                    {ver.id}
                  </h3>
                  {isCurrent && (
                    <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--accent-text)]">
                      선택됨
                    </span>
                  )}
                  <span className="text-[13.5px] text-[var(--text-muted)]">
                    {ver.codename}
                  </span>
                  <span className="font-mono text-[12.5px] tabular-nums text-[var(--text-subtle)]">
                    {ver.releasedAt}
                  </span>
                  {stats && (stats.added > 0 || stats.modified > 0 || stats.removed > 0) && (
                    <span className="font-mono text-[11.5px] text-[var(--text-subtle)]">
                      (공식 트리: +{stats.added} · ~{stats.modified} · -{stats.removed})
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onJumpToVersion(ver.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                >
                  이 버전으로 검색
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="mt-3 max-w-[68ch] text-[14.5px] leading-[1.75] text-[var(--text-secondary)]">
                {ver.summary}
              </p>

              {(ver.addedCommands.length > 0 || ver.changedCommands.length > 0) && (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {ver.addedCommands.map((cmd) => (
                    <button
                      key={`add-${cmd}`}
                      type="button"
                      onClick={() => handleOpenCommand(cmd, ver.id)}
                      className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-[12.5px] text-[var(--accent-text)] transition-opacity hover:opacity-80 whitespace-nowrap shrink-0"
                    >
                      추가 /{cmd}
                    </button>
                  ))}
                  {ver.changedCommands.map((ch) => (
                    <button
                      key={`chg-${ch.command}`}
                      type="button"
                      onClick={() => handleOpenCommand(ch.command, ver.id)}
                      title={ch.note}
                      className="rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-[12.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--divider-strong)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                    >
                      변경 /{ch.command}
                    </button>
                  ))}
                </div>
              )}

              <ul className="mt-5 flex max-w-[68ch] flex-col gap-1.5 text-[13.5px] leading-[1.7] text-[var(--text-muted)]">
                {ver.highlights.map((h, i) => (
                  <li key={i} className="flex gap-2">
                    <span aria-hidden="true" className="text-[var(--text-subtle)]">·</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
