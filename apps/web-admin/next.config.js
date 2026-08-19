/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@avtomaktab/shared'],
  async redirects() {
    return [
      { source: '/routes', destination: '/fleet', permanent: true },
      { source: '/staff-schedules', destination: '/staff', permanent: true },
      { source: '/branches', destination: '/settings?tab=filiallar', permanent: true },
    ];
  },
};

module.exports = nextConfig;
