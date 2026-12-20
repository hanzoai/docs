import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

const generations = [
  ['Zen 1', 'Omni', 'zen-1'],
  ['Zen 2', 'Language and vision', 'zen-2'],
  ['Zen 3', 'Speech and images', 'zen-3'],
  ['Zen 4', 'Coding archive', 'zen-4'],
  ['Zen 5', 'Local inference', 'zen-5'],
  ['Zen 6', 'Long context', 'zen-6'],
  ['Zen 7', 'Sparse Hybrid MoE', 'zen-7'],
  ['Zen 8', 'Neural MoE', 'zen-8'],
];

export function Lineage() {
  return (
    <nav aria-label="Zen model lineage" className="mx-auto max-w-5xl px-5 sm:px-8">
      <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-fd-border bg-fd-border md:grid-cols-4">
        {generations.map(([name, focus, id]) => (
          <li key={name}>
            <Link
              href={`/docs/models#${id}`}
              className="group block h-full bg-fd-card p-4 transition-colors hover:bg-fd-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fd-ring sm:p-6"
            >
              <span className="flex items-center justify-between gap-2 text-lg font-semibold">
                {name}
                <ChevronRight aria-hidden size={16} className="text-fd-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-fd-foreground" />
              </span>
              <span className="mt-1 block text-sm text-text-muted">{focus}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
