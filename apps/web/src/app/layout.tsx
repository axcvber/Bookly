import type { Metadata } from 'next';
import { Hanken_Grotesk } from 'next/font/google';
import { TooltipProvider } from '@/components/ui/tooltip';
import './globals.css';

// Downloaded when the app is built and served from our own site.
const hankenGrotesk = Hanken_Grotesk({ subsets: ['latin', 'latin-ext'] });

export const metadata: Metadata = {
  title: { template: '%s – Bookly', default: 'Bookly' },
  description: 'Appointment booking for service businesses',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={hankenGrotesk.className}>
      <body>
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
