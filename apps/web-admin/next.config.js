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

module.exports = nextConfig;
