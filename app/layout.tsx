import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Limited-AI Hackathon Portal',
  description:
    'Centralized three-stage engineering hackathon portal with 20-prompt AI budget enforcement and Stage 3 global lockdown.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060b18] text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
