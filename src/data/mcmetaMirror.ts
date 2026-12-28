import rawMirror from './mcmetaCommands.json';
import { MCVersionId } from '../types/commands';

export interface McmetaRawEntry {
  p: string;
  u?: string[];
  r?: string;
  t?: boolean;
}

interface McmetaMirrorData {
  source: string;
  syncedAt: string;
  versions: string[];
  entries: Record<string, McmetaRawEntry>;
  byVersion: Record<string, Record<string, string>>;
}

const MIRROR = rawMirror as McmetaMirrorData;

export const MCMETA_INFO = {
  source: MIRROR.source,
  syncedAt: MIRROR.syncedAt,
  versions: MIRROR.versions,
};

export const PERMISSION_LABELS: Record<string, string> = {
  all: '모든 플레이어 (레벨 0)',
  moderators: '모더레이터 (레벨 1)',
  gamemasters: '운영자 / OP (레벨 2)',
  admins: '관리자 (레벨 3)',
  owners: '서버 소유자 (레벨 4)',
  unknown: '버전 메타 없음 (1.21.10 이하)',
};

export interface McmetaCommandSnapshot {
  commandName: string;
  version: MCVersionId;
  permission: string;
  permissionLabel: string;
  usage: string[];
  redirect?: string;
  truncated: boolean;
}

export function getMcmetaCommandNames(version: MCVersionId): string[] {
  const map = MIRROR.byVersion[version];
  return map ? Object.keys(map).sort((a, b) => a.localeCompare(b)) : [];
}

export function getMcmetaCommandCount(version: MCVersionId): number {
  const map = MIRROR.byVersion[version];
  return map ? Object.keys(map).length : 0;
}

export function getMcmetaSnapshot(
  commandName: string,
  version: MCVersionId,
): McmetaCommandSnapshot | null {
  const verMap = MIRROR.byVersion[version];
  if (!verMap) return null;

  const id = verMap[commandName];
  if (!id) return null;

  const entry = MIRROR.entries[id];
  if (!entry) return null;

  if (entry.r) {
    const targetId = verMap[entry.r];
    const targetEntry = targetId ? MIRROR.entries[targetId] : undefined;
    return {
      commandName,
      version,
      permission: entry.p,
      permissionLabel: PERMISSION_LABELS[entry.p] ?? entry.p,
      usage: targetEntry?.u || [],
      redirect: entry.r,
      truncated: Boolean(targetEntry?.t),
    };
  }

  return {
    commandName,
    version,
    permission: entry.p,
    permissionLabel: PERMISSION_LABELS[entry.p] ?? entry.p,
    usage: entry.u || [],
    truncated: Boolean(entry.t),
  };
}

export interface McmetaDiffResult {
  added: string[];
  removed: string[];
  permissionChanged: boolean;
  fromPermission: string;
  toPermission: string;
}

export function diffMcmetaSnapshots(
  commandName: string,
  fromVersion: MCVersionId,
  toVersion: MCVersionId,
): McmetaDiffResult {
  const fromSnap = getMcmetaSnapshot(commandName, fromVersion);
  const toSnap = getMcmetaSnapshot(commandName, toVersion);

  const fromSet = new Set(fromSnap?.usage || []);
  const toSet = new Set(toSnap?.usage || []);

  const added = (toSnap?.usage || []).filter((line) => !fromSet.has(line));
  const removed = (fromSnap?.usage || []).filter((line) => !toSet.has(line));

  const fromPerm = fromSnap?.permission ?? 'unknown';
  const toPerm = toSnap?.permission ?? 'unknown';
  const permissionChanged =
    fromPerm !== 'unknown' && toPerm !== 'unknown' && fromPerm !== toPerm;

  return {
    added,
    removed,
    permissionChanged,
    fromPermission: PERMISSION_LABELS[fromPerm] ?? fromPerm,
    toPermission: PERMISSION_LABELS[toPerm] ?? toPerm,
  };
}

export interface VersionCommandChangeItem {
  commandName: string;
  added: string[];
  removed: string[];
  permissionChanged: boolean;
  fromPermission: string;
  toPermission: string;
}

export interface VersionDiffSummary {
  fromVersion: MCVersionId;
  toVersion: MCVersionId;
  addedCommands: { commandName: string; usageCount: number; permissionLabel: string }[];
  removedCommands: { commandName: string; usageCount: number }[];
  modifiedCommands: VersionCommandChangeItem[];
  unchangedCount: number;
}

export function diffVersionCommands(
  fromVersion: MCVersionId,
  toVersion: MCVersionId,
): VersionDiffSummary {
  const fromNames = new Set(getMcmetaCommandNames(fromVersion));
  const toNames = new Set(getMcmetaCommandNames(toVersion));

  const addedCommands: VersionDiffSummary['addedCommands'] = [];
  const removedCommands: VersionDiffSummary['removedCommands'] = [];
  const modifiedCommands: VersionCommandChangeItem[] = [];
  let unchangedCount = 0;

  for (const name of toNames) {
    if (!fromNames.has(name)) {
      const snap = getMcmetaSnapshot(name, toVersion);
      addedCommands.push({
        commandName: name,
        usageCount: snap?.usage.length ?? 0,
        permissionLabel: snap?.permissionLabel ?? PERMISSION_LABELS.unknown,
      });
    } else {
      const diff = diffMcmetaSnapshots(name, fromVersion, toVersion);
      if (diff.added.length > 0 || diff.removed.length > 0 || diff.permissionChanged) {
        modifiedCommands.push({
          commandName: name,
          ...diff,
        });
      } else {
        unchangedCount += 1;
      }
    }
  }

  for (const name of fromNames) {
    if (!toNames.has(name)) {
      const snap = getMcmetaSnapshot(name, fromVersion);
      removedCommands.push({
        commandName: name,
        usageCount: snap?.usage.length ?? 0,
      });
    }
  }

  return {
    fromVersion,
    toVersion,
    addedCommands,
    removedCommands,
    modifiedCommands,
    unchangedCount,
  };
}

interface RawBrigadierNode {
  type?: string;
  executable?: boolean;
  redirect?: string[];
  permissions?: {
    type?: string;
    permission?: { level?: string };
  };
  children?: Record<string, RawBrigadierNode>;
}

const MAX_LIVE_USAGE_LINES = 300;

function extractLivePermission(node: RawBrigadierNode | undefined): string {
  const perm = node?.permissions;
  if (!perm) return 'unknown';
  if (perm.type === 'minecraft:always_pass') return 'all';
  if (perm.type === 'minecraft:require' && perm.permission?.level) {
    return String(perm.permission.level);
  }
  return 'unknown';
}

function expandLiveUsage(rootName: string, rootNode: RawBrigadierNode) {
  const lines = new Set<string>();
  let truncated = false;

  const pushLine = (line: string) => {
    if (lines.size >= MAX_LIVE_USAGE_LINES) {
      truncated = true;
      return;
    }
    lines.add(line);
  };

  function visit(node: RawBrigadierNode, tokens: string[]) {
    if (truncated) return;
    const childrenEntries = node.children ? Object.entries(node.children) : [];
    const redirect = Array.isArray(node.redirect) ? node.redirect : null;

    if (node.executable) {
      pushLine(tokens.join(' '));
    }

    if (redirect && redirect.length > 0 && tokens.length > 1) {
      const target = redirect.join('/');
      pushLine(target === rootName ? `${tokens.join(' ')} ...` : `${tokens.join(' ')} -> /${target}`);
    } else if (
      rootName === 'execute' &&
      tokens.length === 2 &&
      tokens[1] === 'run' &&
      childrenEntries.length === 0
    ) {
      pushLine(`${tokens.join(' ')} <command>`);
    }

    for (const [key, child] of childrenEntries) {
      if (truncated) return;
      const formatted = child?.type === 'argument' ? `<${key}>` : key;
      visit(child, [...tokens, formatted]);
    }
  }

  visit(rootNode, [rootName]);
  return {
    usage: Array.from(lines).sort((a, b) => a.localeCompare(b)),
    truncated,
  };
}

export function parseLiveMcmetaTree(
  version: MCVersionId,
  rawJson: RawBrigadierNode,
): Record<string, McmetaCommandSnapshot> {
  const children = rawJson?.children || {};
  const result: Record<string, McmetaCommandSnapshot> = {};

  for (const name of Object.keys(children).sort((a, b) => a.localeCompare(b))) {
    const node = children[name];
    const permission = extractLivePermission(node);
    const hasChildren = Boolean(node?.children && Object.keys(node.children).length > 0);
    const redirect =
      !hasChildren && Array.isArray(node?.redirect) && node.redirect.length > 0
        ? String(node.redirect[0])
        : undefined;

    if (redirect) {
      result[name] = {
        commandName: name,
        version,
        permission,
        permissionLabel: PERMISSION_LABELS[permission] ?? permission,
        usage: [],
        redirect,
        truncated: false,
      };
    } else {
      const { usage, truncated } = expandLiveUsage(name, node);
      result[name] = {
        commandName: name,
        version,
        permission,
        permissionLabel: PERMISSION_LABELS[permission] ?? permission,
        usage,
        truncated,
      };
    }
  }

  // Resolve alias usage from target commands
  for (const snap of Object.values(result)) {
    if (snap.redirect && result[snap.redirect]) {
      snap.usage = result[snap.redirect].usage;
      snap.truncated = result[snap.redirect].truncated;
    }
  }

  return result;
}
