import type { Metadata } from 'next';
import { Hanken_Grotesk } from 'next/font/google';
import { connection } from 'next/server';
import { TooltipProvider } from '@/components/ui/tooltip';
import './globals.css';

// Downloaded when the app is built and served from our own site.
const hankenGrotesk = Hanken_Grotesk({ subsets: ['latin', 'latin-ext'] });

export const metadata: Metadata = {
  title: { template: '%s – Bookly', default: 'Bookly' },
  description: 'Appointment booking for service businesses',
};

// Nothing is built in advance: every page needs the script code of its own
// request, see lib/security-headers.ts. The browser would block its scripts.
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  await connection();
  return (
    <html lang="en" className={hankenGrotesk.className}>
      <body>
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
