import type { MetadataRoute } from 'next';

/* 让手机浏览器可以「添加到主屏幕」，打开时没有地址栏，像一个应用 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '法考消盲',
    short_name: '法考消盲',
    description: '只盯该拿分的考点，错了当场看懂，掌握一个少一个，清零为止。',
    start_url: '/',
    display: 'standalone',
    background_color: '#f4f6fb',
    theme_color: '#f4f6fb',
    lang: 'zh-CN',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
