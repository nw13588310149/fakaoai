/*
 * 用户自己的题库（自带资料生成的）：只存在这台设备的浏览器里，服务器不保存。
 * 还有整体的备份：把自己的题库、各题库的进度和错题本、学习档案、设置导出成一个文件，换设备时导回来。
 */
import { validateContent } from '@fakao/content';
import type { ContentDeck } from '@fakao/content';
import { loadProfile, parseProfile, saveProfile } from './profile.ts';
import type { Profile } from './profile.ts';
import { localProgressStore, parseSaved, parseSettings, readLocal, removeLocal, saveActiveDeckId, saveSettings, writeLocal } from './progress-store.ts';
import type { Saved, Settings } from './progress-store.ts';
import { loadWrongBook, parseWrongBook, saveWrongBook } from './wrong-book.ts';
import type { WrongEntry } from './wrong-book.ts';

const INDEX_KEY = 'fakao:decks';
const deckKey = (id: string): string => `fakao:deck:${id}`;

/** 检查一份私有题库能不能用：形状对、是私有的、过得了内容校验（没有错误）。不能用返回 null */
export function parsePrivateDeck(raw: unknown): ContentDeck | null {
  if (!raw || typeof raw !== 'object') return null;
  const deck = raw as ContentDeck;
  if (typeof deck.id !== 'string' || !deck.id || deck.visibility !== 'private') return null;
  try {
    if (validateContent(deck).some((p) => p.level === 'error')) return null;
  } catch {
    return null;
  }
  return deck.kps.length ? deck : null;
}

function readIndex(): string[] {
  const raw = readLocal(INDEX_KEY);
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [];
}

export function listPrivateDecks(): ContentDeck[] {
  return readIndex().flatMap((id) => {
    const deck = parsePrivateDeck(readLocal(deckKey(id)));
    return deck ? [deck] : [];
  });
}

/** 存一份私有题库。存不进去（浏览器空间满了）返回 false */
export function savePrivateDeck(deck: ContentDeck): boolean {
  if (!writeLocal(deckKey(deck.id), deck)) return false;
  const ids = readIndex();
  if (!ids.includes(deck.id)) ids.push(deck.id);
  return writeLocal(INDEX_KEY, ids);
}

/** 删掉一份私有题库，连同它的进度和错题本 */
export function deletePrivateDeck(id: string): void {
  removeLocal(deckKey(id));
  localProgressStore.clear(id);
  saveWrongBook(id, []);
  writeLocal(
    INDEX_KEY,
    readIndex().filter((x) => x !== id),
  );
}

export interface Backup {
  app: 'fakao';
  v: 1;
  exportedAt: string;
  settings: Settings;
  active: string | null;
  /** 只包含用户自己的题库；公共题库不导出 */
  decks: ContentDeck[];
  progress: Saved[];
  /** 学习档案：经验值、每天的数据、成就 */
  profile: Profile;
  /** 题库编号 → 错题本 */
  wrong: Record<string, WrongEntry[]>;
}

/** 检查导入的备份文件：不认识的、坏掉的部分丢掉，整个文件不对返回 null。老版本的备份没有档案和错题本，按空的算 */
export function parseBackup(raw: unknown): Backup | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Partial<Backup>;
  if (data.app !== 'fakao' || data.v !== 1) return null;
  const decks = (Array.isArray(data.decks) ? data.decks : []).flatMap((d) => {
    const deck = parsePrivateDeck(d);
    return deck ? [deck] : [];
  });
  const progress = (Array.isArray(data.progress) ? data.progress : []).flatMap((p) => {
    const saved = parseSaved(p);
    return saved ? [saved] : [];
  });
  const wrong: Backup['wrong'] = {};
  for (const [deckId, book] of Object.entries(data.wrong && typeof data.wrong === 'object' ? data.wrong : {})) {
    const parsed = parseWrongBook(book);
    if (parsed.length) wrong[deckId] = parsed;
  }
  return {
    app: 'fakao',
    v: 1,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    settings: parseSettings(data.settings),
    active: typeof data.active === 'string' ? data.active : null,
    decks,
    progress,
    profile: parseProfile(data.profile),
    wrong,
  };
}

/** 把当前设备上的东西打成一份备份。deckIds = 要带上进度和错题本的题库（包括公共题库） */
export function makeBackup(now: Date, settings: Settings, active: string | null, deckIds: string[]): Backup {
  const progress = deckIds.flatMap((id) => {
    const saved = localProgressStore.load(id);
    return saved ? [saved] : [];
  });
  const wrong: Backup['wrong'] = {};
  for (const id of deckIds) {
    const book = loadWrongBook(id);
    if (book.length) wrong[id] = book;
  }
  return { app: 'fakao', v: 1, exportedAt: now.toISOString(), settings, active, decks: listPrivateDecks(), progress, profile: loadProfile(), wrong };
}

/** 把备份写回这台设备：同名的题库、进度、错题本和学习档案会被备份里的覆盖。返回写进去多少 */
export function applyBackup(backup: Backup): { decks: number; progress: number } {
  let decks = 0;
  for (const deck of backup.decks) if (savePrivateDeck(deck)) decks++;
  for (const saved of backup.progress) localProgressStore.save(saved);
  for (const [deckId, book] of Object.entries(backup.wrong)) saveWrongBook(deckId, book);
  saveProfile(backup.profile);
  saveSettings(backup.settings);
  if (backup.active) saveActiveDeckId(backup.active);
  return { decks, progress: backup.progress.length };
}
