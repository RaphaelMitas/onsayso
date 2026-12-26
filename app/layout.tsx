import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { ReactNode } from 'react';
import { DemoProvider, WorkOSProvider } from '@/components/ConvexClientProvider';
import { demoPerson, isDemo } from '@/lib/demo';
import { sessionToken } from '@/lib/session';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  description: 'Everyone’s AI app can work in the company’s tools, with only the access that person has.',
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f7f6' },
    { media: '(prefers-color-scheme: dark)', color: '#0d100f' },
  ],
};

async function AuthProvider({ children }: { children: ReactNode }) {
  if (isDemo) {
    const person = await demoPerson();
    return (
      <DemoProvider key={person} person={person}>
        {children}
      </DemoProvider>
    );
  }
  return <WorkOSProvider expectAuth={(await sessionToken()) !== null}>{children}</WorkOSProvider>;
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
