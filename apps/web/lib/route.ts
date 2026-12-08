/* 页面地址：用地址里 # 后面的部分区分页面（#/kps、#/kp/编号 ……）。数据都在浏览器里，这样不用请求服务器，返回键也能用。 */

export type Route =
  /** 闯关地图（首页） */
  | { name: 'today' }
  /** 考点列表和考点详情 */
  | { name: 'kps' }
  | { name: 'kp'; id: string }
  /** 复习：该抽查的、薄弱的考点、错题本 */
  | { name: 'review' }
  | { name: 'library' }
  | { name: 'import' }
  /** 法条库：没有 id 是法律列表，有 id 是某一部法 */
  | { name: 'law'; id?: string }
  | { name: 'me' }
  /** 刷题和抽查占满整屏，不显示底部的导航 */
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
    case 'kps':
      return { name: 'kps' };
    case 'kp':
      return parts[1] ? { name: 'kp', id: parts[1] } : { name: 'kps' };
    case 'review':
      return { name: 'review' };
    case 'library':
      return { name: 'library' };
    case 'import':
      return { name: 'import' };
    case 'law':
      return parts[1] ? { name: 'law', id: parts[1] } : { name: 'law' };
    case 'me':
      return { name: 'me' };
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
  if (route.name === 'law' && route.id) return `#/law/${encodeURIComponent(route.id)}`;
  return `#/${route.name}`;
}

/** 导航的四个入口（闯关、复习、资料、我的），以及每个页面算在哪个入口下面 */
export type Tab = 'today' | 'review' | 'library' | 'me';
export function tabOf(route: Route): Tab | null {
  switch (route.name) {
    case 'today':
    case 'kps':
    case 'kp':
      return 'today';
    case 'review':
      return 'review';
    case 'library':
    case 'import':
    case 'law':
      return 'library';
    case 'me':
      return 'me';
    default:
      return null;
  }
}
