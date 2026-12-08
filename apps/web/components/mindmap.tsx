import type { MindmapNode } from '@fakao/content';
import { cx } from './ui';

interface Marks {
  hit: Set<string>;
  path: Set<string>;
}

function Branch({ nodes, marks, depth }: { nodes: MindmapNode[]; marks: Marks; depth: number }) {
  return (
    <ul className={cx("relative space-y-2 before:absolute before:left-0 before:w-px before:bg-line-strong before:content-['']", depth === 0 ? 'ml-4 mt-3 before:-top-3 before:h-3' : 'ml-3.5 mt-2 before:-top-2 before:h-2')}>
      {nodes.map((node, i) => {
        const hit = marks.hit.has(node.id);
        const onPath = marks.path.has(node.id);
        const last = i === nodes.length - 1;
        return (
          <li key={node.id} className="relative pl-5">
            <span aria-hidden className={cx('absolute left-0 top-0 w-px', last ? 'h-[18px]' : 'h-full', onPath ? 'bg-bad' : 'bg-line-strong')} />
            <span aria-hidden className={cx('absolute left-0 top-[18px] h-px w-4', onPath ? 'bg-bad' : 'bg-line-strong')} />
            <div
              data-mm-node={node.id}
              data-mm-hit={hit || undefined}
              className={cx(
                'rounded-lg border px-3 py-2 text-sm leading-6 transition-colors',
                hit ? 'border-bad-line bg-bad-soft font-medium text-bad-ink' : onPath ? 'border-bad-line bg-surface text-ink' : 'border-line bg-surface text-ink-2',
              )}
            >
              {hit ? <span className="mr-2 inline-flex items-center rounded bg-bad px-1.5 align-[1px] text-[11px] font-semibold leading-[18px] text-white">失分点</span> : null}
              {node.text}
            </div>
            {node.children?.length ? <Branch nodes={node.children} marks={marks} depth={depth + 1} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** 考点的结构导图：答错时，失分的那一支从根到节点整条标红，并写明「失分点」 */
export function Mindmap({ root, hit, path }: { root: MindmapNode } & Marks) {
  return (
    <div data-mindmap>
      <div className="inline-flex items-center rounded-lg bg-inverse px-3.5 py-2 text-sm font-semibold leading-6 text-inverse-fg">{root.text}</div>
      {root.children?.length ? <Branch nodes={root.children} marks={{ hit, path }} depth={0} /> : null}
    </div>
  );
}
