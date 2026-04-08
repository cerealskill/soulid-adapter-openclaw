# @soulid/adapter-openclaw

[SOUL ID](https://soulid.io) runtime adapter for [OpenClaw](https://openclaw.ai) — reads an OpenClaw workspace and produces a portable Soul Document.

[![npm](https://img.shields.io/npm/v/@soulid/adapter-openclaw)](https://www.npmjs.com/package/@soulid/adapter-openclaw)
[![spec](https://img.shields.io/badge/spec-v0.3-purple)](https://soulid.io/docs)

## Install

```bash
npm install @soulid/adapter-openclaw
```

## File mapping (SOUL ID v0.3 spec)

| OpenClaw file | → Soul Document field |
|---|---|
| `IDENTITY.md` | `soul_id`, `name`, `archetype` |
| `SOUL.md` | `purpose`, `values` |
| `AGENTS.md` + `SOUL.md` | `capabilities` (inferred from keywords) |
| `MEMORY.md` | `lineage.source`, `memory.index_file` |
| _(always)_ | `runtime_hints` (openclaw preset) |

## Usage

```typescript
import { fromWorkspace, toWorkspace } from '@soulid/adapter-openclaw'

// Read workspace → Soul Document
const doc = fromWorkspace({
  workspacePath: '/path/to/workspace',
  namespace: 'soulid',
  overrides: {
    soul_id: 'soulid:rasputina:v1:001',
    values: ['honesty', 'resourcefulness', 'privacy'],
  }
})

console.log(doc.soul_id)    // soulid:rasputina:v1:001
console.log(doc.name)       // from IDENTITY.md
console.log(doc.purpose)    // from SOUL.md
console.log(doc.capabilities) // inferred from file keywords

// Write soul_id back to IDENTITY.md
toWorkspace(doc, { workspacePath: '/path/to/workspace' })
```

## API

### `fromWorkspace(opts?)`

Parses an OpenClaw workspace into a partial `SoulDocument`.

```typescript
fromWorkspace({
  workspacePath?: string,   // defaults to process.cwd()
  namespace?: string,       // soul_id namespace, default 'soulid'
  overrides?: Partial<SoulDocument>  // fields to override/add
}): Partial<SoulDocument>
```

### `toWorkspace(doc, opts?)`

Writes `name`, `archetype`, `soul_id`, `purpose` back into `IDENTITY.md`.

```typescript
toWorkspace(doc: Partial<SoulDocument>, opts?: { workspacePath?: string }): void
```

### `readWorkspace(opts?)`

Returns the raw markdown strings from the workspace files.

```typescript
readWorkspace({ workspacePath?: string }): {
  soulMd?: string
  identityMd?: string
  memoryMd?: string
  agentsMd?: string
}
```

## Spec

This adapter implements the [RFC-SOULID-0003](https://soulid.io/docs) Runtime Adapter interface.

Required adapter fields declared:
- `runtime: "openclaw"`
- `soul_file: "SOUL.md"`
- `identity_file: "IDENTITY.md"`
- `memory_index: "MEMORY.md"`
- `memory_strategy: "pointer-index"`
- `capabilities_source: "plugins.entries"`
- `lifecycle_hooks: { on_session_start, on_session_end }`

## License

MIT — [soulid.io](https://soulid.io)
