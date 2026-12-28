import { MC_VERSIONS } from '../data/versionRegistry';
import { MCVersionId } from '../types/commands';

export type ThemeId = 'obsidian' | 'paper' | 'slate' | 'redstone' | 'cherry';

const VALID_VERSIONS = new Set<string>(MC_VERSIONS.map((v) => v.id));
const VALID_THEMES = new Set<string>(['obsidian', 'paper', 'slate', 'redstone', 'cherry']);
const COMMAND_ID_RE = /^[a-z0-9_-]{1,64}$/;
export const MAX_NOTE_LEN = 300;
export const MAX_BOOKMARKS = 100;

export function sanitizeCommandId(id: string): string | null {
  const clean = id.trim().toLowerCase();
  return COMMAND_ID_RE.test(clean) ? clean : null;
}

export function sanitizeNote(note: string): string {
  return note.slice(0, MAX_NOTE_LEN);
}

export function sanitizeVersion(v: string): MCVersionId {
  return (VALID_VERSIONS.has(v) ? v : '26.4') as MCVersionId;
}

export function sanitizeTheme(t: string): ThemeId {
  return (VALID_THEMES.has(t) ? t : 'obsidian') as ThemeId;
}
