import type { ContentDeck } from '@fakao/content';
import { cx } from './ui';

/** 开一轮之前选：这一轮先不练哪几档（只列允许跳过、而且题库里有考点的档） */
export function TierSkip({ deck, value, onChange }: { deck: ContentDeck; value: string[]; onChange: (next: string[]) => void }) {
  const tiers = deck.tiers.filter((t) => t.skippable && deck.kps.some((k) => k.tier === t.id));
  if (!tiers.length) return null;
  return (
    <fieldset>
      <legend className="text-sm font-medium text-slate-900">这一轮先不练</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {tiers.map((t) => {
          const on = value.includes(t.id);
          const count = deck.kps.filter((k) => k.tier === t.id).length;
          return (
            <label
              key={t.id}
              className={cx(
                'flex h-11 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm ring-1 ring-inset',
                on ? 'bg-indigo-50 font-medium text-indigo-800 ring-indigo-300' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50',
              )}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-indigo-600"
                checked={on}
                onChange={() => onChange(on ? value.filter((id) => id !== t.id) : [...value, t.id])}
              />
              {t.label}档（{count} 个考点）
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
