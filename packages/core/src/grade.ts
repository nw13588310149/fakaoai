import type { Option, Question } from './types.ts';

export interface GradeResult {
  correct: boolean;
  /** 判错了的选项：该选没选的，和不该选却选了的 */
  misjudged: Option[];
}

/**
 * 按选项判分：每个选项看「选没选」和「该不该选」是否一致。
 * 单选选错时，判错的是两个选项：选中的那个错项和没选的正确项。
 */
export function grade(question: Question, selected: readonly string[]): GradeResult {
  const chosen = new Set(selected);
  const misjudged = question.options.filter((o) => chosen.has(o.id) !== o.correct);
  return { correct: misjudged.length === 0, misjudged };
}
