import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

/* 页面标题跟着当前在哪一页变，由 components/app.tsx 输出 */
export const metadata: Metadata = {
  applicationName: '爱上法考',
  description: '爱上法考：AI 驱动的法考刷题与提分工具。把时间花在真正重要的考点上，答错当场看懂，掌握的不再出。',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f6f8' },
    { media: '(prefers-color-scheme: dark)', color: '#0e0f12' },
  ],
};

/* 页面画出来之前先定好深浅色，免得闪一下。用户选过就按选的，没选过跟系统 */
const THEME_INIT = `try{var m=localStorage.getItem('fakao:theme');var d=m==='dark'||(m!=='light'&&matchMedia('(prefers-color-scheme:dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';}catch(e){document.documentElement.dataset.theme='light';}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
