import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EMSURG CRM | Emsurg Healthcare (India) Pvt. Ltd.",
  description:
    "Enterprise Surgical Sales, Invoicing, Party Ledger & Analytics CRM for Emsurg Healthcare (India) Pvt. Ltd.",
  icons: {
    icon: "/emsurg-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="overflow-x-hidden">
      <body className="antialiased min-h-screen bg-slate-50 text-slate-900 overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
