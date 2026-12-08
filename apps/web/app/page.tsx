import { Trainer } from '@/components/trainer';
import { deck, deckErrors, PREVIEW } from '@/lib/deck';

/* 题库在服务端筛好再传给页面：没审过的内容不开内部试用就不会发到浏览器 */
export default function HomePage() {
  return <Trainer deck={deck} errors={deckErrors} preview={PREVIEW} />;
}
