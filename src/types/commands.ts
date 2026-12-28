export type MCVersionId =
  | '26.4'
  | '26.3'
  | '26.2'
  | '26.1'
  | '1.21.11'
  | '1.21.10'
  | '1.21.9'
  | '1.21.8'
  | '1.21.7'
  | '1.21.6'
  | '1.21.5';

export type CommandCategory =
  | 'basic'
  | 'world'
  | 'entity'
  | 'logic'
  | 'ui'
  | 'server'
  | 'debug';

export type ExecutionEnv = 'chat' | 'command_block' | 'console';

export interface VersionMeta {
  id: MCVersionId;
  order: number; // Higher = newer (11 = 26.4, 1 = 1.21.5)
  releasedAt: string;
  codename: string;
  summary: string;
  usesSnakeCaseGamerules: boolean;
  usesWorldClocks: boolean;
  hasStopwatch: boolean;
  hasSwing: boolean;
  hasUnpublish: boolean;
  hasWaypointDialog: boolean;
  hasFetchProfile: boolean;
  hasSlotsCondition: boolean;
  hasLocal2DCoords: boolean;
  highlights: string[];
  addedCommands: string[];
  changedCommands: { command: string; note: string }[];
}

export interface CommandArg {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface CommandExample {
  label: string;
  command: string;
  /** Optional version-specific override when syntax differs by version */
  legacyCommand?: string;
  legacyUntil?: MCVersionId;
  note?: string;
}

export interface CommandVersionChange {
  version: MCVersionId;
  type: 'added' | 'changed' | 'fixed';
  note: string;
}

export interface CommandEntry {
  id: string;
  name: string; // e.g. "gamerule", "execute", "stopwatch"
  aliases?: string[];
  category: CommandCategory;
  summary: string;
  description?: string;
  keywords: string[]; // Korean + English search terms
  addedIn: MCVersionId | 'older';
  permissionLevel: number; // 0=all, 2=gamemaster/command block, 3=admin, 4=owner
  envs: ExecutionEnv[];
  consoleNote?: string;
  commandBlockTip?: string;
  syntax: string;
  /** Override syntax for versions <= legacyUntil */
  legacySyntax?: string;
  legacySyntaxUntil?: MCVersionId;
  args: CommandArg[];
  examples: CommandExample[];
  versionChanges?: CommandVersionChange[];
  related?: string[];
  featured?: boolean; // boost in default sort
}

export interface GameruleEntry {
  newId: string; // 1.21.11 ~ 26.4
  oldId: string; // 1.21.5 ~ 1.21.10
  type: 'boolean' | 'integer';
  defaultValue: boolean | number;
  invertedFromOld?: boolean;
  category: 'world' | 'player' | 'mob' | 'command' | 'drop';
  description: string;
  keywords: string[];
  note?: string;
}
