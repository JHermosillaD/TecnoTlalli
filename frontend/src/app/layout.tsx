import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "TecnoTlalli",
  description: "Mapa del panorama tecnológico de México",
  icons: {
    icon: "/logo_bro.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="dark">
      <body className={`${inter.className} antialiased text-white bg-slate-950`}>
        {children}
      </body>
    </html>
  );
}
