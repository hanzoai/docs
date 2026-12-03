import { Code } from '@/components/mdx/code';
import { highlightSync } from '@/lib/highlight';

/**
 * A generated code example, highlighted synchronously as its page renders.
 */
export function Example({ lang, code }: { lang: string; code: string }) {
  return <>{highlightSync(code, lang, { pre: Code as never })}</>;
}
