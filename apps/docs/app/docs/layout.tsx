import type { ReactNode } from 'react';
import { Shell } from '@/components/shell';
import 'katex/dist/katex.min.css';

export default function Layout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
