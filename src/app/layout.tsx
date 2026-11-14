import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zen ERP | Müşteri Takip",
  description: "Zen ERP müşteri ilişkileri yönetimi",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="tr"><body>{children}</body></html>;
}
