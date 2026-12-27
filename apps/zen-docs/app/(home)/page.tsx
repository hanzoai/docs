import Link from 'next/link';
import {
  MessageSquare, Download, Terminal, ArrowRight, ExternalLink, Code,
} from 'lucide-react';
import { allModels } from '@zenlm/models';
import ModelLibrary from './ModelLibrary';
import DownloadSection from './DownloadSection';
import { Lineage } from '@/components/Lineage';
import { ZenEnso } from '@/components/ZenEnso';

export default function HomePage() {
  return (
    <main className="min-h-screen">

      <section className="border-b border-fd-border bg-gradient-to-b from-fd-accent to-transparent pt-24 pb-12 sm:pt-28 sm:pb-16">
        <div className="mx-auto mb-9 max-w-3xl px-5 text-center">
          <div className="mb-3 flex justify-center"><ZenEnso size={88} animate /></div>
          <h1 className="mb-4 text-5xl font-bold tracking-tight sm:text-7xl">Zen LM</h1>
          <p className="mx-auto max-w-2xl text-balance text-lg leading-relaxed text-text-muted sm:text-xl">
            Eight generations of models for language, code, vision and speech.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <a href="https://factory.hanzo.ai/zenlm" className="inline-flex items-center gap-2 rounded-xl bg-fd-foreground px-5 py-3 font-semibold text-fd-background hover:opacity-90">
              Hanzo Factory <ArrowRight aria-hidden className="h-4 w-4" />
            </a>
            <a href="https://huggingface.co/zenlm" className="inline-flex items-center gap-2 rounded-xl border border-fd-border px-5 py-3 font-semibold hover:bg-fd-muted">
              <Download className="h-4 w-4" /> Weights
            </a>
          </div>
        </div>
        <Lineage />
      </section>

      <section className="mx-auto grid max-w-5xl gap-9 px-5 py-12 sm:grid-cols-2 sm:px-8 sm:py-16">
        <div>
          <p className="mb-2 text-sm text-text-muted">Zen 7 · Open weights</p>
          <h2 className="text-2xl font-semibold tracking-tight">Run Zen on your own machine</h2>
          <p className="my-4 leading-relaxed text-text-muted">
            Zen 7 activates about 3 billion of its 35 billion parameters per token.
            Choose a checkpoint for your hardware or use hosted inference.
          </p>
          <a className="underline underline-offset-4" href="https://docs.hanzo.ai/docs/models/zen">Run Zen 7</a>
        </div>
        <div>
          <p className="mb-2 text-sm text-text-muted">Zen 8 · Research Preview</p>
          <h2 className="text-2xl font-semibold tracking-tight">What survives an infinite context?</h2>
          <p className="my-4 leading-relaxed text-text-muted">
            Neural MoE explores how a model could keep learning as a project grows.
            Which decisions should it remember, and when should it forget an old rule?
          </p>
          <a className="underline underline-offset-4" href="https://docs.hanzo.ai/docs/models/zen8">Explore infinite context</a>
        </div>
      </section>

      {/* ── Download / Run Locally ────────────────────────── */}
      <section id="download" className="border-t border-fd-border bg-fd-muted/30">
        <div className="mx-auto max-w-5xl px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4">
              Run locally — 100% private
            </h2>
            <p className="text-fd-muted-foreground max-w-xl mx-auto">
              Download open-weight Zen models and run them on your own hardware. Works with Ollama, LM Studio, llama.cpp, and Transformers.
            </p>
          </div>

          <DownloadSection />
        </div>
      </section>

      {/* ── Why Zen ──────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 py-20">
        <div className="grid md:grid-cols-3 gap-8">
          <WhyCard
            icon={<MessageSquare className="h-6 w-6" />}
            title="Free to chat"
            desc="Try every model instantly on Hanzo Chat. No credit card, no signup. Upgrade for higher limits and API access."
          />
          <WhyCard
            icon={<Download className="h-6 w-6" />}
            title="Run it yourself"
            desc="Apache 2.0 licensed weights on HuggingFace. Download GGUF for Ollama and LM Studio, or full precision for training."
          />
          <WhyCard
            icon={<Code className="h-6 w-6" />}
            title="Build with the API"
            desc="Use the Hanzo API with Python, TypeScript or HTTP. Check the catalog for hosted models."
          />
        </div>
      </section>

      {/* ── Open Weight Models ────────────────────────────── */}
      <section className="border-t border-fd-border bg-fd-muted/30">
        <div className="mx-auto max-w-5xl px-6 py-20">
          <div className="flex items-end justify-between mb-10">
            <div>
              <h2 className="text-3xl font-bold tracking-tight mb-2">Open weight models</h2>
              <p className="text-fd-muted-foreground">Download and run — Apache 2.0</p>
            </div>
            <a
              href="https://huggingface.co/zenlm"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-2 text-sm font-medium hover:underline"
            >
              All on HuggingFace <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <OpenModelCard name="Zen Nano" id="zen-nano" hf="zenlm/zen-nano-0.6b" size="0.6B" ctx="32K" arch="Dense" ollama="hf.co/zenlm/zen-nano-0.6b" />
            <OpenModelCard name="Zen Eco" id="zen-eco" hf="zenlm/zen-eco-4b" size="4B" ctx="32K" arch="Dense" ollama="hf.co/zenlm/zen-eco-4b" />
            <OpenModelCard name="Zen" id="zen" hf="zenlm/zen-8b" size="8–32B" ctx="32K" arch="Dense" ollama="hf.co/zenlm/zen-8b" />
            <OpenModelCard name="Zen Pro" id="zen-pro" hf="zenlm/zen-pro-32b" size="32B" ctx="32K" arch="Dense" ollama="hf.co/zenlm/zen-pro-32b" />
            <OpenModelCard name="Zen Max" id="zen-max" hf="zenlm/zen-max" size="235B (22B active)" ctx="131K" arch="MoE" ollama="hf.co/zenlm/zen-max" />
            <OpenModelCard name="Zen Coder" id="zen5-coder" hf="zenlm/zen5-coder" size="32B" ctx="131K" arch="Dense" ollama="hf.co/zenlm/zen5-coder" />
          </div>
        </div>
      </section>

      {/* ── Quick API ─────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 py-20">
        <div className="flex items-end justify-between mb-8">
          <div>
            <h2 className="text-3xl font-bold tracking-tight mb-2">Developer API</h2>
            <p className="text-fd-muted-foreground">Use a model enabled for your account.</p>
          </div>
          <Link href="/docs/api" className="hidden sm:inline-flex items-center gap-2 text-sm font-medium hover:underline">
            Full docs <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid md:grid-cols-2 gap-6 mb-8">
          <div className="rounded-xl border border-fd-border bg-fd-background overflow-hidden">
            <div className="flex items-center gap-2 border-b border-fd-border px-4 py-2.5 text-xs text-fd-muted-foreground bg-fd-muted/50">
              <Terminal className="h-3.5 w-3.5" /> Python
            </div>
            <pre className="p-5 text-sm overflow-x-auto"><code>{`uv pip install hanzoai

from hanzoai import Hanzo

client = Hanzo()
r = client.chat.completions.create(
    model="zen6",
    messages=[{"role": "user", "content": "Hello!"}],
)
print(r.choices[0].message.content)`}</code></pre>
          </div>

          <div className="rounded-xl border border-fd-border bg-fd-background overflow-hidden">
            <div className="flex items-center gap-2 border-b border-fd-border px-4 py-2.5 text-xs text-fd-muted-foreground bg-fd-muted/50">
              <Terminal className="h-3.5 w-3.5" /> curl
            </div>
            <pre className="p-5 text-sm overflow-x-auto"><code>{`curl https://api.hanzo.ai/v1/chat/completions \\
  -H "Authorization: Bearer $HANZO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "zen6",
    "messages": [
      {"role": "user", "content": "Hello!"}
    ]
  }'`}</code></pre>
          </div>
        </div>

        <p className="text-sm text-fd-muted-foreground mb-8">
          The endpoint takes and returns the standard chat-completions JSON shape, so an
          HTTP client already written against that shape works here once its base URL
          points at <code>https://api.hanzo.ai/v1</code> and it sends a Hanzo key.
        </p>

        <div className="flex flex-wrap gap-4 items-center">
          <a href="https://platform.hanzo.ai" target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-fd-primary px-6 py-2.5 text-sm font-semibold text-fd-primary-foreground hover:opacity-90 transition">
            Get API key
          </a>
          <Link href="/docs/api" className="inline-flex items-center gap-2 text-sm hover:underline">
            API reference <ArrowRight className="h-4 w-4" />
          </Link>
          <span className="text-sm text-fd-muted-foreground">From $0.15 / 1M tokens</span>
        </div>
      </section>

      {/* ── Full Model Library ────────────────────────────── */}
      <section className="border-t border-fd-border bg-fd-muted/30">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold tracking-tight mb-3">All {allModels.length} models</h2>
            <p className="text-fd-muted-foreground">Text, code, vision, audio, image, 3D, safety, embeddings, and agents</p>
          </div>
          <ModelLibrary />
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────── */}
      <section className="border-t border-fd-border">
        <div className="mx-auto max-w-3xl px-6 py-24 text-center">
          <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-5">
            Ready to start?
          </h2>
          <p className="text-fd-muted-foreground mb-10 text-lg">
            Chat for free, download weights, or build with the API.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a href="https://hanzo.chat" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2.5 rounded-2xl bg-fd-primary px-8 py-4 text-base font-semibold text-fd-primary-foreground hover:opacity-90 transition shadow-lg">
              <MessageSquare className="h-5 w-5" /> Start chatting free
            </a>
            <a href="#download"
              className="inline-flex items-center justify-center gap-2.5 rounded-2xl border border-fd-border px-8 py-4 text-base font-semibold hover:bg-fd-muted transition">
              <Download className="h-5 w-5" /> Download weights
            </a>
            <a href="https://platform.hanzo.ai" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2.5 rounded-2xl border border-fd-border px-8 py-4 text-base font-semibold hover:bg-fd-muted transition">
              <Terminal className="h-5 w-5" /> Get API key
            </a>
          </div>
        </div>
      </section>

      {/* ── Research & Blog ──────────────────────────────── */}
      <section className="border-t border-fd-border bg-fd-muted/30">
        <div className="mx-auto max-w-5xl px-6 py-12">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <h3 className="text-lg font-bold mb-1">Research &amp; Writing</h3>
              <p className="text-sm text-fd-muted-foreground">Papers, technical reports, and updates from the Zen LM team</p>
            </div>
            <Link href="/blog" className="text-sm hover:underline inline-flex items-center gap-1">
              All posts <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {/* Featured posts */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
            <Link href="/blog/open-training-hanzo-network"
              className="rounded-xl border border-fd-primary/30 bg-fd-primary/5 p-5 hover:bg-fd-primary/10 transition block">
              <div className="text-[10px] font-semibold tracking-widest uppercase text-fd-primary mb-2">New · Open Training</div>
              <h4 className="text-sm font-bold mb-2 leading-snug">Training Zen 5 in the Open: Contribute Data, Shape the Model</h4>
              <p className="text-xs text-fd-muted-foreground leading-relaxed">How Hanzo Network works, how to submit agentic training data, and what contributors receive.</p>
            </Link>
            <Link href="/docs/models/zen5"
              className="rounded-xl border border-fd-border bg-fd-background p-5 hover:bg-fd-muted/30 transition block">
              <div className="text-[10px] font-semibold tracking-widest uppercase text-fd-muted-foreground mb-2">Archive</div>
              <h4 className="text-sm font-bold mb-2 leading-snug">Zen 5 — Zen MoDE, 2M Context, Open Training</h4>
              <p className="text-xs text-fd-muted-foreground leading-relaxed">Architecture overview, training data program, research access, and live training dashboard.</p>
            </Link>
            <Link href="/blog/zen-lm-launch"
              className="rounded-xl border border-fd-border bg-fd-background p-5 hover:bg-fd-muted/30 transition block">
              <div className="text-[10px] font-semibold tracking-widest uppercase text-fd-muted-foreground mb-2">Launch</div>
              <h4 className="text-sm font-bold mb-2 leading-snug">Zen LM: 100+ Open-Source Models for Every Use Case</h4>
              <p className="text-xs text-fd-muted-foreground leading-relaxed">The first four generations, specialist models and safety research.</p>
            </Link>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href="https://factory.hanzo.ai/zenlm/papers" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-fd-border bg-fd-background px-4 py-2.5 text-sm font-medium hover:bg-fd-muted transition">
              <ArrowRight className="h-3.5 w-3.5" /> All papers
            </a>
            <Link href="/blog"
              className="inline-flex items-center gap-2 rounded-xl border border-fd-border bg-fd-background px-4 py-2.5 text-sm font-medium hover:bg-fd-muted transition">
              <ArrowRight className="h-3.5 w-3.5" /> Blog
            </Link>
            <Link href="/docs" className="inline-flex items-center gap-2 rounded-xl border border-fd-border bg-fd-background px-4 py-2.5 text-sm font-medium hover:bg-fd-muted transition">
              <ArrowRight className="h-3.5 w-3.5" /> Documentation
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────── */}
      <section className="border-t border-fd-border">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-8 mb-10">
            <div className="lg:col-span-2">
              <div className="text-lg font-bold mb-3">🪷 Zen LM</div>
              <p className="text-sm text-fd-muted-foreground mb-4 max-w-xs">
                Models by Hanzo AI and Zoo Labs Foundation. Each release has its own license and availability.
              </p>
              <div className="flex gap-3">
                <a href="https://huggingface.co/zenlm" target="_blank" rel="noopener noreferrer"
                  className="text-fd-muted-foreground hover:text-fd-foreground transition text-xs">HuggingFace</a>
                <a href="https://factory.hanzo.ai/zenlm" target="_blank" rel="noopener noreferrer"
                  className="text-fd-muted-foreground hover:text-fd-foreground transition text-xs">Hanzo Factory</a>
              </div>
            </div>
            <FooterColumn title="Use it" links={[
              { text: 'Hanzo Chat (free)', href: 'https://hanzo.chat', external: true },
              { text: 'Download weights', href: '#download' },
              { text: 'HuggingFace', href: 'https://huggingface.co/zenlm', external: true },
              { text: 'All models', href: '/docs/models' },
            ]} />
            <FooterColumn title="Build" links={[
              { text: 'API reference', href: '/docs/api' },
              { text: 'Get API key', href: 'https://platform.hanzo.ai', external: true },
              { text: 'Python SDK', href: 'https://git.hanzo.ai/hanzoai/python-sdk', external: true },
              { text: 'Pricing', href: '/docs/api/pricing' },
            ]} />
            <FooterColumn title="Research" links={[
              { text: 'Zen 5 archive', href: '/docs/models/zen5' },
              { text: 'Hanzo Network', href: 'https://hanzo.network', external: true },
              { text: 'Submit training data', href: 'https://hanzo.ai/zen5/contribute', external: true },
              { text: 'Blog', href: '/blog' },
              { text: 'Papers', href: 'https://factory.hanzo.ai/zenlm/papers', external: true },
            ]} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-fd-border pt-6 text-xs text-fd-muted-foreground">
            <span>&copy; 2016–2026 Hanzo AI Inc. Techstars &apos;17.</span>
            <div className="flex gap-4">
              <a href="https://hanzo.ai/privacy" className="hover:text-fd-foreground">Privacy</a>
              <a href="https://hanzo.ai/terms" className="hover:text-fd-foreground">Terms</a>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

/* ─── Sub-components ─────────────────────────────────── */

function WhyCard({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="text-center px-4">
      <div className="inline-flex rounded-2xl bg-fd-muted p-4 text-fd-foreground mb-5">{icon}</div>
      <h3 className="text-lg font-bold mb-3">{title}</h3>
      <p className="text-sm text-fd-muted-foreground leading-relaxed">{desc}</p>
    </div>
  );
}

function OpenModelCard({ name, id, hf, size, ctx, arch, ollama }: {
  name: string; id: string; hf: string; size: string; ctx: string; arch: string; ollama: string;
}) {
  return (
    <div className="rounded-xl border border-fd-border bg-fd-background p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <h4 className="font-semibold">{name}</h4>
          <p className="text-xs text-fd-muted-foreground font-mono mt-0.5">{size} · {arch} · {ctx} ctx</p>
        </div>
        <Link href={`/docs/models/${id}`} className="text-xs text-fd-muted-foreground hover:underline">docs</Link>
      </div>
      <div className="space-y-2 mb-4">
        <div className="rounded-lg bg-fd-muted px-3 py-2 text-xs font-mono">
          ollama run {ollama}
        </div>
      </div>
      <div className="flex gap-2 flex-wrap">
        <a href={`https://huggingface.co/${hf}`} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs bg-fd-muted px-2.5 py-1 rounded-full hover:bg-fd-border transition">
          <Download className="h-2.5 w-2.5" /> Download
        </a>
        <a href={`https://hanzo.chat?model=${id}`} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs bg-fd-primary text-fd-primary-foreground px-2.5 py-1 rounded-full hover:opacity-90 transition">
          <MessageSquare className="h-2.5 w-2.5" /> Chat
        </a>
      </div>
    </div>
  );
}

function FooterColumn({ title, links }: { title: string; links: { text: string; href: string; external?: boolean }[] }) {
  return (
    <div>
      <h4 className="font-semibold text-sm mb-3">{title}</h4>
      <ul className="space-y-2">
        {links.map(link => (
          <li key={link.text}>
            {link.external ? (
              <a href={link.href} target="_blank" rel="noopener noreferrer"
                className="text-sm text-fd-muted-foreground hover:text-fd-foreground transition">
                {link.text}
              </a>
            ) : (
              <Link href={link.href} className="text-sm text-fd-muted-foreground hover:text-fd-foreground transition">
                {link.text}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
