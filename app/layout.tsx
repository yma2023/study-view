import type { Metadata } from "next";import "./globals.css";import "./blue-theme.css";
export const metadata:Metadata={title:"Study View — 学習カレンダー",description:"カレンダーからPDF・学習メモ・ポモドーロを一緒に使える学習記録。",icons:{icon:"/favicon.svg",shortcut:"/favicon.svg"}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="ja"><body>{children}</body></html>}
