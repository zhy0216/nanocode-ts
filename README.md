# nanocode

Minimal Claude Code alternative in a single TypeScript file (~250 lines), powered by [Vercel AI SDK](https://sdk.vercel.ai/).

A TypeScript rewrite of [nanocode](https://github.com/1rgs/nanocode).

## Features

- **Single file** — the entire agent lives in `nanocode.ts`
- **6 built-in tools** — read, write, edit, glob, grep, bash
- **Multi-provider** — Anthropic API or OpenRouter
- **Conversational** — maintains full message history across turns
- **Agentic** — up to 10 tool calls per turn with streamed output

## Setup

Requires [Bun](https://bun.sh/).

```bash
bun install
```

Set your API key:

```bash
# Anthropic (default)
export ANTHROPIC_API_KEY="sk-ant-..."

# Or use OpenRouter for access to many models
export OPENROUTER_API_KEY="sk-or-..."
```

## Usage

```bash
bun nanocode.ts
```

```
nanocode | claude-opus-4-5 (Anthropic) | /home/user/project

────────────────────────────────────────────────────────────────────────────────
❯ find all TODO comments in the codebase
────────────────────────────────────────────────────────────────────────────────

⏺ Grep(TODO)
  ⎿  src/main.ts:42:// TODO: handle edge case ... +3 lines

⏺ Found 4 TODO comments across 2 files.
```

Commands: `/q` or `exit` to quit, `/c` to clear conversation history.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Anthropic API key |
| `OPENROUTER_API_KEY` | — | OpenRouter API key (uses OpenRouter when set) |
| `MODEL` | `claude-opus-4-5` | Model ID override |

## Credits

Inspired by and based on [nanocode](https://github.com/1rgs/nanocode).
