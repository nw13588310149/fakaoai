import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

/* 页面标题不在这里写：它跟着当前在哪一页变，由 components/app.tsx 输出 */
export const metadata: Metadata = {
  applicationName: '法考消盲',
  description: '只盯该拿分的考点，错了当场看懂，掌握一个少一个，清零为止。',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f4f6fb',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
