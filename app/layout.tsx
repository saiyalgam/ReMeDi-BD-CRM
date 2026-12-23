import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'ReMeDi Lead Tracker', template: '%s · ReMeDi Lead Tracker' },
  description: 'Opportunity pipeline for Neurosynaptic Communications Pvt. Ltd. (NCPL): tenders, RFPs, grants, CSR and relationship leads.'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@600;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap" />
      </head>
      <body>
        {/* Apply the saved light/dark choice before first paint (dark is the default). */}
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('remedi-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}" }} />
        {children}
      </body>
    </html>
  );
}
