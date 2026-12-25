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
    description: 'Sparse Hybrid MoE (35B-A3B) open-weight and hosted flagship (Base, Mini true ternary, Coder, Cyber).',
    icon: 'Zap',
    models: ['zen7'],
  },
  {
    id: 'zen6',
    name: 'Zen 6',
    description: '27B dense (3:1 GDN), small dense Zen 6 Nano (0.8B/2B/4B/9B), and verified true ternary Zen 6 Mini (2B/4B/9B/27B).',
    icon: 'Sparkles',
    models: ['zen6'],
  },
  {
    id: 'zen5',
    name: 'Zen 5',
    description: 'Zen 5 35B-A3B (weights pending, docs only) and small dense Zen 5 Nano 9B.',
    icon: 'Rocket',
    models: ['zen5'],
  },
  {
    id: 'zen4',
    name: 'Zen 4',
    description: 'Zen 4 80B-A3B Sparse MoE Instruct (Standard thinking mode, no thinking switch).',
    icon: 'Sparkles',
    models: ['zen4'],
  },
  {
    id: 'code',
    name: 'Code',
    description: 'Specialized models for code generation, review, and debugging.',
    icon: 'Code',
    models: ['zen-coder', 'zen-code'],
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
