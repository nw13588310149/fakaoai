import type { Metadata } from 'next';
import { AdminPage } from '@/components/admin';

export const metadata: Metadata = { title: '管理后台 · 爱上法考', robots: { index: false, follow: false } };

/* 管理端：/admin。页面本身不带任何数据，数据都由浏览器调 /api/admin/* 取，那边按管理员身份放行 */
export default function Page() {
  return <AdminPage />;
}
