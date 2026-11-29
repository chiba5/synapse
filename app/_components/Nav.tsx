'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { Brain } from 'lucide-react';

const links = [
  { href: '/chat', label: 'Chat' },
  { href: '/morning', label: 'Morning' },
  { href: '/daily-reports', label: '日報' },
  { href: '/notes', label: 'ノート' },
  { href: '/archive', label: 'アーカイブ' },
];

// 時間の記録は本人（TIMELOG_OWNER_EMAIL）にだけ出す。判定は API に聞く（layout で判定すると 404 ページまで動的になりビルドが落ちる）
const timelogLink = { href: '/timelog', label: '時間' };

export default function Nav() {
  const pathname = usePathname();
  const [showTimelog, setShowTimelog] = useState(false);
  useEffect(() => {
    fetch('/api/timelog?check=1')
      .then((res) => setShowTimelog(res.ok))
      .catch(() => {});
  }, []);
  const items = showTimelog ? [...links, timelogLink] : links;
  return (
    <nav className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-sm px-4 h-12 flex items-center gap-1">
      <Link href="/" className="flex items-center gap-1.5 mr-4">
        <Brain className="h-4 w-4 text-primary" />
        <span className="text-sm font-semibold tracking-tight">Synapse</span>
      </Link>
      {items.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            'px-3 py-1.5 rounded-md text-sm transition-colors',
            pathname === href || pathname.startsWith(href + '/')
              ? 'bg-secondary text-secondary-foreground font-medium'
              : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60'
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
