import type { MindmapNode } from '@fakao/content';
import { cx } from './ui';

interface Marks {
  /** 判错的选项对应的节点 */
  hit: Set<string>;
  /** 从根到这些节点一路上的节点 */
  path: Set<string>;
}

function Branch({ nodes, marks }: { nodes: MindmapNode[]; marks: Marks }) {
  return (
    <ul className="ml-3 mt-2 space-y-2 border-l border-slate-300">
      {nodes.map((node) => {
        const hit = marks.hit.has(node.id);
        const onPath = marks.path.has(node.id);
        return (
          <li key={node.id} className="relative pl-5">
            <span aria-hidden className={cx('absolute left-0 top-[19px] h-px w-4', onPath ? 'bg-rose-400' : 'bg-slate-300')} />
            <div
              className={cx(
                'rounded-xl px-3 py-2 text-sm leading-6 ring-1 ring-inset',
                hit ? 'bg-rose-50 font-medium text-rose-900 ring-rose-400' : onPath ? 'bg-white text-rose-800 ring-rose-200' : 'bg-white text-slate-700 ring-slate-200',
              )}
            >
              {hit ? <span className="mr-2 inline-block rounded-md bg-rose-600 px-1.5 py-0.5 align-[1px] text-[11px] font-semibold leading-4 text-white">错在这里</span> : null}
              {node.text}
            </div>
            {node.children?.length ? <Branch nodes={node.children} marks={marks} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** 考点的导图。写成缩进的树而不是放射状的图：手机竖屏上不用缩放就能读完 */
export function Mindmap({ root, hit, path }: { root: MindmapNode } & Marks) {
  return (
    <div>
      <div className="inline-block rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold leading-6 text-white">{root.text}</div>
      {root.children?.length ? <Branch nodes={root.children} marks={{ hit, path }} /> : null}
    </div>
  );
}
