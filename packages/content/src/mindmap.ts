import type { MindmapNode } from './types.ts';

/** 把导图摊平成列表，先根后子 */
export function flattenMindmap(root: MindmapNode): MindmapNode[] {
  const out: MindmapNode[] = [];
  const walk = (node: MindmapNode): void => {
    out.push(node);
    for (const child of node.children ?? []) walk(child);
  };
  walk(root);
  return out;
}

/** 从根到指定节点一路上的编号：界面用它把失分的那一支整条标出来。找不到返回空数组 */
export function pathToNode(root: MindmapNode, nodeId: string): string[] {
  if (root.id === nodeId) return [root.id];
  for (const child of root.children ?? []) {
    const rest = pathToNode(child, nodeId);
    if (rest.length) return [root.id, ...rest];
  }
  return [];
}
