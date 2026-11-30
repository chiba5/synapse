import { notFound } from 'next/navigation';
import { Clock, Newspaper } from 'lucide-react';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// 本人が見る機能の入れ物（2026-11-30 作り変え：time-log と Digest だけにした）
const sections = [
  { href: '/digest', label: 'Digest', desc: '朝のブリーフ（X と夜の調査）', icon: Newspaper },
  { href: '/timelog', label: '時間の記録', desc: '前日の過ごし方と診断', icon: Clock },
];

export default async function Home() {
  if (!(await isTimelogViewer().catch(() => false))) notFound();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 p-8">
      <h1 className="text-4xl font-bold tracking-tight">Synapse</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-md">
        {sections.map(({ href, label, desc, icon: Icon }) => (
          <a
            key={href}
            href={href}
            className="rounded-lg border border-border p-4 flex flex-col items-center gap-2 text-center hover:bg-secondary/60 transition-colors"
          >
            <Icon className="h-5 w-5 text-muted-foreground" />
            <p className="text-sm font-medium">{label}</p>
            <p className="text-xs text-muted-foreground">{desc}</p>
          </a>
        ))}
      </div>
    </main>
  );
}
