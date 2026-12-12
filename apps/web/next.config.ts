import type { NextConfig } from 'next';
const apiOrigin=process.env.TRIPSPHERE_API_ORIGIN?.replace(/\/$/,'');
const nextConfig: NextConfig = {
  images: { remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }] },
  async rewrites() {
    return apiOrigin ? [{ source: '/api/v1/:path*', destination: `${apiOrigin}/api/v1/:path*` }] : [];
  }
};
export default nextConfig;
