import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { ReactNode } from 'react';
import { DemoProvider, WorkOSProvider } from '@/components/ConvexClientProvider';
import { demoPerson, isDemo } from '@/lib/demo';
import { productName } from '@/lib/product';
import { sessionToken } from '@/lib/session';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  title: productName,
  description: 'Give every employee’s AI the access that person has, with a name on every action.',
};

async function AuthProvider({ children }: { children: ReactNode }) {
  if (isDemo) return <DemoProvider person={await demoPerson()}>{children}</DemoProvider>;
  return <WorkOSProvider expectAuth={(await sessionToken()) !== null}>{children}</WorkOSProvider>;
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
