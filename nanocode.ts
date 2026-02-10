#!/usr/bin/env bun
/**nanocode - minimal claude code alternative*/

import { Glob } from "bun";
import { readFileSync, writeFileSync, statSync, readdirSync } from "fs";
import { join, resolve } from "path";

const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY;
const API_URL = OPENROUTER_KEY
  ? "https://openrouter.ai/api/v1/messages"
  : "https://api.anthropic.com/v1/messages";
const MODEL =
  process.env.MODEL ??
  (OPENROUTER_KEY ? "anthropic/claude-opus-4.5" : "claude-opus-4-5");

// ANSI colors
const RESET = "\x1b[0m",
  BOLD = "\x1b[1m",
  DIM = "\x1b[2m";
const BLUE = "\x1b[34m",
  CYAN = "\x1b[36m",
  GREEN = "\x1b[32m",
  _YELLOW = "\x1b[33m",
  RED = "\x1b[31m";

// --- Tool implementations ---

type ToolArgs = Record<string, any>;

function read(args: ToolArgs): string {
  const lines = readFileSync(args.path, "utf-8").split("\n");
  // preserve trailing newline representation
  if (lines[lines.length - 1] === "") lines.pop();
  const offset: number = args.offset ?? 0;
  const limit: number = args.limit ?? lines.length;
  const selected = lines.slice(offset, offset + limit);
  return selected
    .map(
      (line, idx) =>
        `${String(offset + idx + 1).padStart(4)}| ${line}`
    )
    .join("\n");
}

function write(args: ToolArgs): string {
  writeFileSync(args.path, args.content);
  return "ok";
}

function edit(args: ToolArgs): string {
  const text = readFileSync(args.path, "utf-8");
  const old: string = args.old;
  const replacement: string = args.new;
  if (!text.includes(old)) return "error: old_string not found";
  const count = text.split(old).length - 1;
  if (!args.all && count > 1)
    return `error: old_string appears ${count} times, must be unique (use all=true)`;
  const result = args.all
    ? text.replaceAll(old, replacement)
    : text.replace(old, replacement);
  writeFileSync(args.path, result);
  return "ok";
}

function glob(args: ToolArgs): string {
  const basePath = args.path ?? ".";
  const pattern = args.pat;
  const g = new Glob(pattern);
  const files: { path: string; mtime: number }[] = [];
  for (const match of g.scanSync({ cwd: resolve(basePath) })) {
    const fullPath = join(basePath, match);
    try {
      const st = statSync(fullPath);
      if (st.isFile()) files.push({ path: fullPath, mtime: st.mtimeMs });
    } catch {
      files.push({ path: fullPath, mtime: 0 });
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return files.map((f) => f.path).join("\n") || "none";
}

function grep(args: ToolArgs): string {
  const pattern = new RegExp(args.pat);
  const basePath = resolve(args.path ?? ".");
  const hits: string[] = [];

  function walk(dir: string) {
    if (hits.length >= 50) return;
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (hits.length >= 50) return;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!entry.name.startsWith(".") && entry.name !== "node_modules")
            walk(full);
        } else if (entry.isFile()) {
          try {
            const lines = readFileSync(full, "utf-8").split("\n");
            for (let i = 0; i < lines.length && hits.length < 50; i++) {
              if (pattern.test(lines[i]))
                hits.push(`${full}:${i + 1}:${lines[i]}`);
            }
          } catch {}
        }
      }
    } catch {}
  }

  walk(basePath);
  return hits.join("\n") || "none";
}

async function bash(args: ToolArgs): Promise<string> {
  const proc = Bun.spawn(["sh", "-c", args.cmd], {
    stdout: "pipe",
    stderr: "pipe",
    cwd: process.cwd(),
  });

  const outputLines: string[] = [];
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        console.log(`  ${DIM}│ ${line}${RESET}`);
        outputLines.push(line + "\n");
      }
    }
    if (buffer) {
      console.log(`  ${DIM}│ ${buffer}${RESET}`);
      outputLines.push(buffer);
    }
  } catch {}

  // Also capture stderr
  const stderrText = await new Response(proc.stderr).text();
  if (stderrText) {
    for (const line of stderrText.split("\n")) {
      if (line) {
        console.log(`  ${DIM}│ ${line}${RESET}`);
        outputLines.push(line + "\n");
      }
    }
  }

  await proc.exited;
  return outputLines.join("").trim() || "(empty)";
}

// --- Tool definitions ---

type ToolDef = {
  description: string;
  params: Record<string, string>;
  fn: (args: ToolArgs) => string | Promise<string>;
};

const TOOLS: Record<string, ToolDef> = {
  read: {
    description: "Read file with line numbers (file path, not directory)",
    params: { path: "string", offset: "number?", limit: "number?" },
    fn: read,
  },
  write: {
    description: "Write content to file",
    params: { path: "string", content: "string" },
    fn: write,
  },
  edit: {
    description:
      "Replace old with new in file (old must be unique unless all=true)",
    params: { path: "string", old: "string", new: "string", all: "boolean?" },
    fn: edit,
  },
  glob: {
    description: "Find files by pattern, sorted by mtime",
    params: { pat: "string", path: "string?" },
    fn: glob,
  },
  grep: {
    description: "Search files for regex pattern",
    params: { pat: "string", path: "string?" },
    fn: grep,
  },
  bash: {
    description: "Run shell command",
    params: { cmd: "string" },
    fn: bash,
  },
};

async function runTool(
  name: string,
  args: ToolArgs
): Promise<string> {
  try {
    return await TOOLS[name].fn(args);
  } catch (err) {
    return `error: ${err}`;
  }
}

function makeSchema(): any[] {
  return Object.entries(TOOLS).map(([name, { description, params }]) => {
    const properties: Record<string, any> = {};
    const required: string[] = [];
    for (const [paramName, paramType] of Object.entries(params)) {
      const isOptional = paramType.endsWith("?");
      const baseType = paramType.replace("?", "");
      properties[paramName] = {
        type: baseType === "number" ? "integer" : baseType,
      };
      if (!isOptional) required.push(paramName);
    }
    return {
      name,
      description,
      input_schema: { type: "object", properties, required },
    };
  });
}

async function callApi(
  messages: any[],
  systemPrompt: string
): Promise<any> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "anthropic-version": "2023-06-01",
  };
  if (OPENROUTER_KEY) {
    headers["Authorization"] = `Bearer ${OPENROUTER_KEY}`;
  } else {
    headers["x-api-key"] = process.env.ANTHROPIC_API_KEY ?? "";
  }

  const response = await fetch(API_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8192,
      system: systemPrompt,
      messages,
      tools: makeSchema(),
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`API ${response.status}: ${body}`);
  }

  return response.json();
}

function separator(): string {
  const cols = process.stdout.columns ?? 80;
  return `${DIM}${"─".repeat(Math.min(cols, 80))}${RESET}`;
}

function renderMarkdown(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, `${BOLD}$1${RESET}`);
}

async function main() {
  console.log(
    `${BOLD}nanocode${RESET} | ${DIM}${MODEL} (${OPENROUTER_KEY ? "OpenRouter" : "Anthropic"}) | ${process.cwd()}${RESET}\n`
  );

  const messages: any[] = [];
  const systemPrompt = `Concise coding assistant. cwd: ${process.cwd()}`;

  const prompt = (): string | null => {
    process.stdout.write(`${BOLD}${BLUE}❯${RESET} `);
    // Bun supports prompt() but we use console.write + readLine for consistency
    return (globalThis as any).prompt?.("") ?? null;
  };

  // Use Bun's readline
  const rl = require("readline").createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const ask = (): Promise<string> =>
    new Promise((resolve) => {
      rl.question(`${BOLD}${BLUE}❯${RESET} `, (answer: string) => {
        resolve(answer);
      });
    });

  while (true) {
    try {
      console.log(separator());
      const userInput = (await ask()).trim();
      console.log(separator());

      if (!userInput) continue;
      if (userInput === "/q" || userInput === "exit") break;
      if (userInput === "/c") {
        messages.length = 0;
        console.log(`${GREEN}⏺ Cleared conversation${RESET}`);
        continue;
      }

      messages.push({ role: "user", content: userInput });

      // Agentic loop: keep calling API until no more tool calls
      while (true) {
        const response = await callApi(messages, systemPrompt);
        const contentBlocks: any[] = response.content ?? [];
        const toolResults: any[] = [];

        for (const block of contentBlocks) {
          if (block.type === "text") {
            console.log(`\n${CYAN}⏺${RESET} ${renderMarkdown(block.text)}`);
          }

          if (block.type === "tool_use") {
            const toolName: string = block.name;
            const toolArgs: ToolArgs = block.input;
            const firstVal = String(Object.values(toolArgs)[0] ?? "");
            const argPreview = firstVal.slice(0, 50);
            console.log(
              `\n${GREEN}⏺ ${toolName.charAt(0).toUpperCase() + toolName.slice(1)}${RESET}(${DIM}${argPreview}${RESET})`
            );

            const result = await runTool(toolName, toolArgs);
            const resultLines = result.split("\n");
            let preview = resultLines[0].slice(0, 60);
            if (resultLines.length > 1) {
              preview += ` ... +${resultLines.length - 1} lines`;
            } else if (resultLines[0].length > 60) {
              preview += "...";
            }
            console.log(`  ${DIM}⎿  ${preview}${RESET}`);

            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: result,
            });
          }
        }

        messages.push({ role: "assistant", content: contentBlocks });

        if (toolResults.length === 0) break;
        messages.push({ role: "user", content: toolResults });
      }

      console.log();
    } catch (err: any) {
      if (err?.code === "ERR_USE_AFTER_CLOSE") break;
      console.log(`${RED}⏺ Error: ${err}${RESET}`);
    }
  }

  rl.close();
}

main();
