import type { Metadata } from 'next';
import { IBM_Plex_Sans, Noto_Serif_SC } from 'next/font/google';
import './globals.css';

const sans = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--font-sans' });
const serif = Noto_Serif_SC({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--font-serif' });

export const metadata: Metadata = {
  title: 'Daily Blog 编辑部',
  description: 'Karpathy 90 博客每日中文精选'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className={`${sans.variable} ${serif.variable}`}>{children}</body>
    </html>
  );
}
