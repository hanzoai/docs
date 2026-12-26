/**
 * @zenlm/models — Model family groupings for display purposes.
 */

import type { ModelFamily } from './types'

export const families: ModelFamily[] = [
  {
    id: 'satori',
    name: 'Satori-1',
    description: 'Recursive Latent Architecture (HIP-0369) — Research Preview Alpha · Researcher Access Only (in training).',
    icon: 'Atom',
    models: ['satori-1'],
  },
  {
    id: 'zen8',
    name: 'Zen 8',
    description: 'Neural MoE (Adaptive intelligence, HIP-1491) — Private Research (no public weights).',
    icon: 'Cpu',
    models: ['zen8'],
  },
  {
    id: 'zen7',
    name: 'Zen 7',
    description: 'Sparse Hybrid MoE (56.82B total = 20.50B auxiliary PLE + 36.32B core MoE + vision; 3B active) — Base (BF16/NVFP4/MLX 4-bit/GGUF), Mini (True Ternary PTQ1_0 GGUF only), Coder, and Cyber.',
    icon: 'Zap',
    models: ['zen7', 'zen7-mini', 'zen7-coder', 'zen7-cyber'],
  },
  {
    id: 'zen6',
    name: 'Zen 6',
    description: '27B dense flagship (NVFP4/MLX 4-bit/GGUF), small dense Zen 6 Nano (0.8B/2B/4B/9B), and True Ternary PTQ1_0 GGUF Zen 6 Mini (2B/4B/9B/27B).',
    icon: 'Sparkles',
    models: ['zen6', 'zen6-nano', 'zen6-mini'],
  },
  {
    id: 'zen5',
    name: 'Zen 5 (Archival)',
    description: 'Archival / Historical — superseded in production by Zen 6 & Zen 7. Zen 5 Nano 9B MLX 4-bit weights archived on Hugging Face.',
    icon: 'Rocket',
    models: ['zen5'],
  },
  {
    id: 'zen4',
    name: 'Zen 4 (Archival)',
    description: 'Zen 4 80B-A3B Sparse MoE Instruct (live Apache-2.0 MLX 4-bit weights) and earlier Zen 1–3 archival generations.',
    icon: 'Sparkles',
    models: ['zen4', 'zen3', 'zen2', 'zen1'],
  },
  {
    id: 'code',
    name: 'Code',
    description: 'Specialized models for code generation, review, and debugging.',
    icon: 'Code',
    models: ['zen7-coder', 'zen-coder', 'zen-code'],
  },
  {
    id: 'embedding',
    name: 'Embedding & Retrieval',
    description: 'Text embeddings and search reranking via API.',
    icon: 'Search',
    models: [
      'zen-embedding', 'zen-reranker',
    ],
  },
  {
    id: 'image',
    name: 'Image Generation',
    description: 'Text-to-image generation via API.',
    icon: 'Image',
    models: [
      'zen3-image', 'zen3-image-fast', 'zen3-image-ssd',
    ],
  },
  {
    id: 'audio',
    name: 'Audio & Speech',
    description: 'Speech-to-text, text-to-speech, and music generation.',
    icon: 'Mic',
    models: [
      'zen3-asr', 'zen3-tts', 'zen-musician',
    ],
  },
  {
    id: 'foundation',
    name: 'Foundation & Domain Presets',
    description: 'Efficient local models and shared-weight domain presets.',
    icon: 'Brain',
    models: ['zen-eco', 'zen', 'zen-pro'],
  },
  {
    id: 'safety',
    name: 'Safety',
    description: 'Content moderation and safety guardrail models.',
    icon: 'Shield',
    models: ['zen3-guard', 'zen-guard'],
  },
  {
    id: 'agents',
    name: 'Agents',
    description: 'Agent-optimized models for tool use and planning.',
    icon: 'Network',
    models: ['zen-agent'],
  },
]
