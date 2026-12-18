const { PHASE_DEVELOPMENT_SERVER } = require('next/constants');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@schoolhub/shared'],
  async redirects() {
    return [
      { source: '/routes', destination: '/fleet', permanent: true },
      { source: '/staff-schedules', destination: '/staff', permanent: true },
      { source: '/branches', destination: '/settings?tab=filiallar', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        // HTML / RSC — deploydan keyin eski bundle bilan to‘qnashmasin
        source: '/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-cache, no-store, max-age=0, must-revalidate',
          },
        ],
      },
      // Hashli static fayllar — uzoq cache OK. Faqat prod: dev chunk nomlari heshsiz,
      // immutable bo‘lsa brauzer eski kodni ushlab qoladi.
      ...(process.env.NODE_ENV === 'production'
        ? [
            {
              source: '/_next/static/:path*',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=31536000, immutable',
                },
              ],
            },
          ]
        : []),
    ];
  },
};

// 3000 dan boshqa portdagi dev server o'z kesh papkasiga yozadi (.next-3011 ...):
// ikki server bitta papkani bo'lishsa, bir-birining chunk'larini o'chiradi (ChunkLoadError).
module.exports = (phase) => {
  const port = process.env.PORT;
  const ownDir = phase === PHASE_DEVELOPMENT_SERVER && port && port !== '3000';
  return { ...nextConfig, distDir: ownDir ? `.next-${port}` : '.next' };
};
