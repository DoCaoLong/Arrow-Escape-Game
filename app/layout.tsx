import type { Metadata } from 'next';
import './globals.css';
import { Baloo_2 } from 'next/font/google';
const font=Baloo_2({subsets:['latin','vietnamese'],weight:['500','600','700','800'],display:'swap',variable:'--font-game'});
export const metadata: Metadata={title:'Arrow Escape – Next.js',description:'400 levels · server-authoritative arrow puzzle'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="vi"><body className={font.variable}>{children}</body></html>}
