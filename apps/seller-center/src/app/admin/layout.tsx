import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** « atlas admin » on the home screen: its own name and icon, opening the admin (2026-12-23). */
export const metadata: Metadata = {
  manifest: '/admin.webmanifest',
  applicationName: 'atlas admin',
  appleWebApp: { capable: true, title: 'atlas admin', statusBarStyle: 'default' },
  icons: {
    icon: [{ url: '/icons/admin-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/admin-180.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default function AdminLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
