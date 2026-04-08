import type { SoulDocument } from '@soulid/core'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface OpenClawAdapterOptions {
  /** Path to the OpenClaw workspace directory. Defaults to process.cwd() */
  workspacePath?: string
}

export interface OpenClawWorkspace {
  soulMd?: string       // SOUL.md contents
  identityMd?: string   // IDENTITY.md contents
  memoryMd?: string     // MEMORY.md contents
  agentsMd?: string     // AGENTS.md contents
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

/**
 * Read raw markdown files from an OpenClaw workspace.
 */
export function readWorkspace(opts: OpenClawAdapterOptions = {}): OpenClawWorkspace {
  const base = opts.workspacePath ?? process.cwd()
  const read = (file: string) => {
    const p = join(base, file)
    return existsSync(p) ? readFileSync(p, 'utf8') : undefined
  }
  return {
    soulMd:     read('SOUL.md'),
    identityMd: read('IDENTITY.md'),
    memoryMd:   read('MEMORY.md'),
    agentsMd:   read('AGENTS.md'),
  }
}

// ---------------------------------------------------------------------------
// Parse helpers
// ---------------------------------------------------------------------------

function extractField(md: string, label: string): string | undefined {
  // Matches: "- **Label:** value", "**Label:** value", "- Label: value", "Label: value"
  const re = new RegExp(
    `(?:^|\\n)[^\\n]*?\\*{0,2}${label}\\*{0,2}:?\\*{0,2}\\s+([^\\n]+)`,
    'i'
  )
  const m = md.match(re)
  return m?.[1]?.replace(/\*\*/g, '').trim() || undefined
}

function extractBulletList(md: string, afterHeading: string): string[] {
  const re = new RegExp(`${afterHeading}[\\s\\S]*?(?=\\n##|$)`, 'i')
  const section = md.match(re)?.[0] ?? ''
  return [...section.matchAll(/^\s*[-*]\s+(.+)/gm)]
    .map(m => m[1].trim())
    .filter(Boolean)
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

// ---------------------------------------------------------------------------
// fromWorkspace — parse OpenClaw files → SoulDocument
// ---------------------------------------------------------------------------

/**
 * Parse an OpenClaw workspace into a partial Soul Document.
 * Pass `overrides` to fill in fields that can't be inferred from files.
 *
 * File mapping (per SOUL ID v0.3 spec):
 *   IDENTITY.md → soul_id, name, archetype
 *   SOUL.md     → purpose, values, capabilities (hinted)
 *   MEMORY.md   → lineage pointer-index
 *   AGENTS.md   → runtime_hints
 */
export function fromWorkspace(
  opts: OpenClawAdapterOptions & {
    overrides?: Partial<SoulDocument>
    namespace?: string
  } = {}
): Partial<SoulDocument> {
  const ws = readWorkspace(opts)
  const namespace = opts.namespace ?? 'soulid'

  // --- IDENTITY.md ---
  let name = 'unknown'
  let archetype = 'assistant'
  let rawSoulId: string | undefined

  if (ws.identityMd) {
    name      = extractField(ws.identityMd, 'Name')      ?? name
    archetype = extractField(ws.identityMd, 'Creature')  ??
                extractField(ws.identityMd, 'Archetype') ?? archetype
  }

  rawSoulId = `${namespace}:${slugify(name)}:v1:001`

  // --- SOUL.md → purpose + values ---
  let purpose = `${name} — OpenClaw AI agent`
  let values: string[] = ['helpfulness', 'honesty', 'resourcefulness']

  if (ws.soulMd) {
    // Try to pull the first sentence of the soul as purpose
    const firstSentence = ws.soulMd
      .replace(/^#.*$/mg, '')         // strip headings
      .replace(/\n+/g, ' ')
      .match(/[A-Z][^.!?]{10,}[.!?]/)?.[0]
    if (firstSentence) purpose = firstSentence.trim()

    // Extract bullet values from SOUL.md
    const soulValues = extractBulletList(ws.soulMd, '## Core')
      .map(v => slugify(v.split('.')[0].split(' ').slice(0, 3).join(' ')))
      .filter(v => v.length > 0)
    if (soulValues.length) values = soulValues
  }

  // --- Capabilities: infer from TOOLS.md + AGENTS.md keywords ---
  const capabilities: string[] = []
  const capKeywords: Record<string, string[]> = {
    web_search:    ['web_search', 'brave', 'search'],
    browser:       ['browser', 'cdp', 'playwright'],
    code:          ['exec', 'shell', 'code', 'terminal'],
    memory:        ['memory', 'MEMORY.md'],
    calendar:      ['calendar', 'gog', 'google'],
    email:         ['email', 'gmail', 'mail'],
    discord:       ['discord'],
    telegram:      ['telegram'],
    image_gen:     ['image_generate', 'image gen'],
    tts:           ['tts', 'elevenlabs', 'voice'],
    obs:           ['obs', 'websocket'],
    github:        ['github', 'gh '],
    cron:          ['cron', 'heartbeat'],
  }

  const fullText = [ws.soulMd, ws.agentsMd, ws.memoryMd].join('\n').toLowerCase()
  for (const [cap, keywords] of Object.entries(capKeywords)) {
    if (keywords.some(k => fullText.includes(k.toLowerCase()))) {
      capabilities.push(cap)
    }
  }

  // --- Memory strategy (always pointer-index for OpenClaw) ---
  const memory = {
    type: 'persistent' as const,
    backend: 'file' as const,
    index_file: 'MEMORY.md',
    strategy: 'pointer-index',
    daily_path: 'memory/YYYY-MM-DD.md',
  }

  // --- Lineage ---
  const lineage = {
    origin: `${namespace}:${slugify(name)}:v1`,
    created_at: new Date().toISOString().split('T')[0],
    source: opts.workspacePath ?? process.cwd(),
  }

  // --- Runtime hints ---
  const runtime_hints = {
    preferred_runtime: 'openclaw',
    soul_file: 'SOUL.md',
    identity_file: 'IDENTITY.md',
    memory_index: 'MEMORY.md',
    memory_strategy: 'pointer-index',
    capabilities_source: 'plugins.entries',
    lifecycle_hooks: {
      on_session_start: 'read SOUL.md + IDENTITY.md + MEMORY.md',
      on_session_end: 'write memory/YYYY-MM-DD.md',
    },
  }

  const doc: Partial<SoulDocument> = {
    soul_id:      rawSoulId as any,
    name,
    archetype:    slugify(archetype),
    purpose,
    values,
    capabilities,
    memory:       memory as any,
    lineage:      lineage as any,
    runtime_hints: runtime_hints as any,
    ...opts.overrides,
  }

  return doc
}

// ---------------------------------------------------------------------------
// toWorkspace — write Soul Document back into OpenClaw files
// ---------------------------------------------------------------------------

/**
 * Write a Soul Document's identity fields back into IDENTITY.md.
 * This only updates IDENTITY.md — it does NOT overwrite SOUL.md or MEMORY.md.
 */
export function toWorkspace(
  doc: Partial<SoulDocument>,
  opts: OpenClawAdapterOptions = {}
): void {
  const base = opts.workspacePath ?? process.cwd()
  const identityPath = join(base, 'IDENTITY.md')

  const lines = [
    '# IDENTITY.md - Who Am I?',
    '',
    `- **Name:** ${doc.name ?? 'unknown'}`,
    `- **Archetype:** ${doc.archetype ?? 'assistant'}`,
    `- **Soul ID:** \`${doc.soul_id ?? ''}\``,
    `- **Purpose:** ${doc.purpose ?? ''}`,
    '',
    '---',
    '',
    `_Generated by @soulid/adapter-openclaw on ${new Date().toISOString().split('T')[0]}_`,
  ]

  writeFileSync(identityPath, lines.join('\n') + '\n')
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export { type SoulDocument } from '@soulid/core'
