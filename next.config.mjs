import { setupDevPlatform } from '@cloudflare/next-on-pages/next-dev';
import withSerwistInit from '@serwist/next';

if (process.env.NODE_ENV === 'development') {
  // fire-and-forget: Windows では await すると hang することがある
  setupDevPlatform().catch(() => {});
}

const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  additionalPrecacheEntries: [{ url: '/offline', revision: null }],
  reloadOnOnline: true,
  cacheOnNavigation: true,
  disable: process.env.NODE_ENV === 'development',
});

/** @type {import('next').NextConfig} */
// 画像の変換は使っていない。外の画像を中継しうる受け口（/_next/image）を閉じておく
const nextConfig = { images: { unoptimized: true } };

export default withSerwist(nextConfig);
