import type { ContentDeck } from '@fakao/content';
import { cx, Icon } from './ui';

/** 开一轮之前选：这一轮先不练哪几档（只列允许跳过、而且题库里有考点的档） */
export function TierSkip({ deck, value, onChange }: { deck: ContentDeck; value: string[]; onChange: (next: string[]) => void }) {
  const tiers = deck.tiers.filter((t) => t.skippable && deck.kps.some((k) => k.tier === t.id));
  if (!tiers.length) return null;
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-ink">这一轮先不练</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {tiers.map((t) => {
          const on = value.includes(t.id);
          const count = deck.kps.filter((k) => k.tier === t.id).length;
          return (
            <label
              key={t.id}
              className={cx(
                'relative flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-xl border px-3.5 text-sm transition-colors active:scale-[0.98] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand',
                on ? 'border-brand bg-brand-soft font-medium text-brand-ink' : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink',
              )}
            >
              <input type="checkbox" className="peer sr-only" checked={on} onChange={() => onChange(on ? value.filter((id) => id !== t.id) : [...value, t.id])} />
              <span aria-hidden className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors', on ? 'border-brand bg-brand text-brand-fg' : 'border-line-strong bg-surface')}>
                {on ? <Icon name="check" className="h-3.5 w-3.5" /> : null}
              </span>
              {t.label}档（{count} 个考点）
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
