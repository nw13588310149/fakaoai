import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '爱上法考',
    short_name: '爱上法考',
    description: 'AI 驱动的法考刷题与提分工具。把时间花在真正重要的考点上。',
    start_url: '/',
    display: 'standalone',
    background_color: '#f5f6f8',
    theme_color: '#e5484d',
    lang: 'zh-CN',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
