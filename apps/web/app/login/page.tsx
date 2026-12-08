import type { Metadata } from 'next';
import { LoginPage } from '@/components/login';

export const metadata: Metadata = { title: '登录 · 爱上法考' };

/* 单独的登录页：/login。页面本身不带任何题库内容，登录、注册都由浏览器调 /api/auth/* */
export default function Page() {
  return <LoginPage />;
}
