import type { Metadata } from "next";
import { HeaderNav } from "@/components/global/header-nav";
import { Footer } from "@/components/global/footer";
import { SwRegister } from "@/components/global/sw-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "云城像素社 - GDUFSMC",
  description: "广外我的世界同好交流会网站，实时查看服务器状态、地图概览、新闻动态与游玩帮助。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
      <html lang="zh-CN">
        <body className="min-h-screen flex flex-col antialiased">
          <HeaderNav />
          <main className="flex-1 bg-white">{children}</main>
          <Footer />
          {/* SW 已停用 (ENABLED=false); 挂载它是为了注销并清理遗留缓存/注册 */}
          <SwRegister />
        </body>
      </html>
  );
}
