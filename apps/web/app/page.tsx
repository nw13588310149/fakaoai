import { App } from '@/components/app';
import { catalog, PREVIEW } from '@/lib/decks';

/* 页面只拿到公共题库的清单（名字、题量），题库内容由浏览器按需从 /api/deck 取：没审过的内容不开内部试用就不会发到浏览器 */
export default function HomePage() {
  return <App catalog={catalog()} preview={PREVIEW} />;
}
