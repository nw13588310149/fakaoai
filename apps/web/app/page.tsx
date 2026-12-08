import { App } from '@/components/app';
import { deck, deckErrors, kpFreq, PREVIEW } from '@/lib/deck';

/* 公共题库在服务端筛好再传给页面：没审过的内容不开内部试用就不会发到浏览器 */
export default function HomePage() {
  return <App deck={deck} errors={deckErrors} preview={PREVIEW} kpFreq={kpFreq} />;
}
