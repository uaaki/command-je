import fs from 'node:fs';
import path from 'node:path';

/**
 * Mirrors official Minecraft Java Edition Brigadier command trees from misode/mcmeta
 * into src/data/mcmetaCommands.json with content deduplication across versions.
 *
 * Usage: node scripts/sync-mcmeta-commands.mjs
 */

const VERSIONS = [
  '26.4',
  '26.3',
  '26.2',
  '26.1',
  '1.21.11',
  '1.21.10',
  '1.21.9',
  '1.21.8',
  '1.21.7',
  '1.21.6',
  '1.21.5',
];

const MAX_USAGE_LINES = 300;
const OUT_FILE = path.resolve(process.cwd(), 'src/data/mcmetaCommands.json');

function extractPermission(node) {
  const perm = node?.permissions;
  if (!perm) return 'unknown';
  if (perm.type === 'minecraft:always_pass') return 'all';
  if (perm.type === 'minecraft:require' && perm.permission?.level) {
    return String(perm.permission.level);
  }
  return 'unknown';
}

function expandCommandUsage(rootName, rootNode) {
  const lines = new Set();
  let truncated = false;

  const pushLine = (line) => {
    if (lines.size >= MAX_USAGE_LINES) {
      truncated = true;
      return;
    }
    lines.add(line);
  };

  function visit(node, tokens) {
    if (truncated) return;

    const childrenEntries = node?.children ? Object.entries(node.children) : [];
    const redirect = Array.isArray(node?.redirect) ? node.redirect : null;

    if (node?.executable) {
      pushLine(tokens.join(' '));
    }

    if (redirect && redirect.length > 0 && tokens.length > 1) {
      const target = redirect.join('/');
      if (target === rootName) {
        pushLine(`${tokens.join(' ')} ...`);
      } else {
        pushLine(`${tokens.join(' ')} -> /${target}`);
      }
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

  const sorted = Array.from(lines).sort((a, b) => a.localeCompare(b));
  return { usage: sorted, truncated };
}

async function fetchVersionTree(version) {
  const url = `https://raw.githubusercontent.com/misode/mcmeta/${version}-summary/commands/data.json`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${version} (${res.status}): ${url}`);
  }
  return res.json();
}

async function main() {
  const entryMap = new Map();
  const entries = {};
  const byVersion = {};
  let nextId = 0;

  for (const version of VERSIONS) {
    process.stdout.write(`Fetching JE ${version} ... `);
    const json = await fetchVersionTree(version);
    const children = json?.children || {};
    const names = Object.keys(children).sort();
    const versionIndex = {};

    for (const name of names) {
      const node = children[name];
      const permission = extractPermission(node);
      const hasChildren = Boolean(node?.children && Object.keys(node.children).length > 0);
      const redirect =
        !hasChildren && Array.isArray(node?.redirect) && node.redirect.length > 0
          ? String(node.redirect[0])
          : undefined;

      const record = { p: permission };
      if (redirect) {
        record.r = redirect;
      } else {
        const { usage, truncated } = expandCommandUsage(name, node);
        record.u = usage;
        if (truncated) record.t = true;
      }

      const key = JSON.stringify(record);
      let id = entryMap.get(key);
      if (!id) {
        id = String(nextId++);
        entryMap.set(key, id);
        entries[id] = record;
      }
      versionIndex[name] = id;
    }

    byVersion[version] = versionIndex;
    console.log(`${names.length} commands`);
  }

  const output = {
    source: 'misode/mcmeta',
    syncedAt: new Date().toISOString().slice(0, 10),
    versions: VERSIONS,
    entries,
    byVersion,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(output), 'utf8');

  const sizeKb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
  console.log(`\nSaved ${OUT_FILE}`);
  console.log(`Unique snapshots: ${nextId}, bundle size: ${sizeKb} KB`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
