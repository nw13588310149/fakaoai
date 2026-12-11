/* 页面地址：用地址里 # 后面的部分区分页面（#/practice、#/kp/编号 ……）。数据都在浏览器里，这样不用请求服务器，返回键也能用。 */

/** 「我的」下面的二级页：学习记录、学习计划、收藏、成就、设置、帮助反馈、关于 */
export const ME_SECTIONS = ['record', 'plan', 'favorites', 'badges', 'settings', 'feedback', 'about'] as const;
export type MeSection = (typeof ME_SECTIONS)[number];

export type Route =
  /** 今日（首页）：今天该做什么，只有一个主按钮 */
  | { name: 'today' }
  /** 制定学习计划：选方向、刷题顺序、每天练多少，确认后直接开始刷 */
  | { name: 'setup' }
  /** 刷题：当前题库、练习方式、按科目进入 */
  | { name: 'practice' }
  /** 考点列表（group = 只看某一个科目）和考点精讲 */
  | { name: 'kps'; group?: string }
  | { name: 'kp'; id: string }
  /** 模拟考试：选题量、考试、成绩、历史记录 */
  | { name: 'exam' }
  /** 错题：该复习的考点、错题本 */
  | { name: 'review' }
  /** 题库与资料：换题库、导入自己的资料、法条库、考试信息 */
  | { name: 'library' }
  | { name: 'import' }
  /** 法条库：没有 id 是法律列表，有 id 是某一部法 */
  | { name: 'law'; id?: string }
  | { name: 'me'; section?: MeSection }
  /** 套餐与问答点：余额、买套餐、我的订单 */
  | { name: 'plans' }
  /** 答题和抽查占满整屏，不显示导航 */
  | { name: 'play' }
  | { name: 'recheck' };

export function parseRoute(hash: string): Route {
  const parts = hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  switch (parts[0]) {
    case 'practice':
      return { name: 'practice' };
    case 'setup':
      return { name: 'setup' };
    case 'kps':
      return parts[1] ? { name: 'kps', group: parts[1] } : { name: 'kps' };
    case 'kp':
      return parts[1] ? { name: 'kp', id: parts[1] } : { name: 'kps' };
    case 'exam':
      return { name: 'exam' };
    case 'review':
      return { name: 'review' };
    case 'library':
      return { name: 'library' };
    case 'import':
      return { name: 'import' };
    case 'law':
      return parts[1] ? { name: 'law', id: parts[1] } : { name: 'law' };
    case 'me': {
      const section = ME_SECTIONS.find((s) => s === parts[1]);
      return section ? { name: 'me', section } : { name: 'me' };
    }
    case 'plans':
      return { name: 'plans' };
    case 'play':
      return { name: 'play' };
    case 'recheck':
      return { name: 'recheck' };
    default:
      return { name: 'today' };
  }
}

export function formatRoute(route: Route): string {
  if (route.name === 'today') return '#/';
  if (route.name === 'kp') return `#/kp/${encodeURIComponent(route.id)}`;
  if (route.name === 'kps' && route.group) return `#/kps/${encodeURIComponent(route.group)}`;
  if (route.name === 'law' && route.id) return `#/law/${encodeURIComponent(route.id)}`;
  if (route.name === 'me' && route.section) return `#/me/${route.section}`;
  return `#/${route.name}`;
}

/** 导航的四个入口（今日、刷题、错题、我的），以及每个页面算在哪个入口下面 */
export type Tab = 'today' | 'practice' | 'review' | 'me';
export function tabOf(route: Route): Tab | null {
  switch (route.name) {
    case 'today':
    case 'setup':
      return 'today';
    case 'practice':
    case 'exam':
    case 'kps':
    case 'kp':
    case 'library':
    case 'import':
    case 'law':
      return 'practice';
    case 'review':
      return 'review';
    case 'me':
    case 'plans':
      return 'me';
    default:
      return null;
  }
}
