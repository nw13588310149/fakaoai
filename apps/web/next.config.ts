import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  /* 两个共用包直接以 TypeScript 源码的形式引入，由 Next 来编译 */
  transpilePackages: ['@fakao/core', '@fakao/content'],
  /* 仓库根目录在上两级：共用包在 apps/web 之外 */
  turbopack: { root: path.join(import.meta.dirname, '..', '..') },
  devIndicators: false,
};

export default config;
