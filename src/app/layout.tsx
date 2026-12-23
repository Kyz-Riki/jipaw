import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Riki & Ziva • ESP32 Companion",
  description:
    "Kirim GIF/foto, pesan jarak jauh, dan ucapan bermelodi 8-bit ke ESP32 Riki (Device A) & Ziva (Device B).",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Riki & Ziva",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1c1917",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased bg-[#1c1917]`}
    >
      <body className="min-h-full flex flex-col bg-[#1c1917] text-[#e7e5e4]">
        {children}
      </body>
    </html>
  );
}
