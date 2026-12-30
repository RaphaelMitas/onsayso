import type { MetadataRoute } from 'next';
import { productName } from '@/lib/product';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: productName,
    short_name: productName,
    start_url: '/',
    display: 'standalone',
    background_color: '#f6f7f6',
    theme_color: '#f6f7f6',
    icons: [
      { src: '/icon.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
