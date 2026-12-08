/*
 * 只在服务端用（app/page.tsx 导入）：读题库，按审核状态筛好，再交给页面。
 * 带 'use client' 的组件和它们引用的文件不要导入这个文件，也不要直接导入题库 JSON：
 * 那样整份题库（包括没审过的题）会被打进发给浏览器的代码里。
 */
import { publishable, validateContent } from '@fakao/content';
import type { ContentDeck } from '@fakao/content';
import raw from '@fakao/content/decks/civil-general.json';

const full = raw as unknown as ContentDeck;

/**
 * 内部试用：把还没审过的内容也拿出来刷，每道题上标「待审」。
 * 开发时（npm run dev）默认打开；正式构建默认关闭，要显式设 NEXT_PUBLIC_PREVIEW=1 才打开（npm run trial 会设）。
 * 首页是构建时生成的静态页，所以这个开关在构建时就定下来了。
 */
export const PREVIEW: boolean =
  process.env.NEXT_PUBLIC_PREVIEW === '1' || (process.env.NEXT_PUBLIC_PREVIEW !== '0' && process.env.NODE_ENV !== 'production');

/** 给页面的题库：内部试用时是整份，否则只有人工审过的内容 */
export const deck: ContentDeck = PREVIEW ? full : publishable(full);

/** 给页面的这份题库本身的错误（有的话页面直接报出来，不让刷） */
export const deckErrors = validateContent(deck).filter((p) => p.level === 'error');
