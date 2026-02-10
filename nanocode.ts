#!/usr/bin/env bun
/**nanocode - minimal claude code alternative, powered by ai-sdk*/

import { $, Glob } from "bun";
import { readFileSync, writeFileSync, statSync, readdirSync } from "fs";
import { join, resolve } from "path";
import { generateText, tool, stepCountIs, type ModelMessage } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { z } from "zod";

const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY;
const MODEL_ID =
  process.env.MODEL ??
  (OPENROUTER_KEY ? "anthropic/claude-opus-4.5" : "claude-opus-4-5");

const model = OPENROUTER_KEY
  ? createOpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: OPENROUTER_KEY,
    })(MODEL_ID)
  : createAnthropic()(MODEL_ID);

const RESET = "\x1b[0m",
  BOLD = "\x1b[1m",
  DIM = "\x1b[2m";
const BLUE = "\x1b[34m",
  CYAN = "\x1b[36m",
  GREEN = "\x1b[32m",
  RED = "\x1b[31m";

function logged<T extends z.ZodType>(
  name: string,
  description: string,
  inputSchema: T,
  fn: (args: z.infer<T>) => string | Promise<string>,
) {
  return tool({
    description,
    inputSchema,
    execute: async (args: z.infer<T>) => {
      const preview = String(
        Object.values(args as Record<string, unknown>)[0] ?? "",
      ).slice(0, 50);
      console.log(
        `\n${GREEN}⏺ ${name[0].toUpperCase()}${name.slice(1)}${RESET}(${DIM}${preview}${RESET})`,
      );
      try {
        const result = await fn(args);
        const lines = result.split("\n");
        let out = lines[0].slice(0, 60);
        if (lines.length > 1) out += ` ... +${lines.length - 1} lines`;
        else if (lines[0].length > 60) out += "...";
        console.log(`  ${DIM}⎿  ${out}${RESET}`);
        return result;
      } catch (err) {
        const msg = `error: ${err}`;
        console.log(`  ${DIM}⎿  ${msg}${RESET}`);
        return msg;
      }
    },
  });
}

const tools = {
  read: logged(
    "read",
    "Read file with line numbers (file path, not directory)",
    z.object({
      path: z.string(),
      offset: z.number().optional(),
      limit: z.number().optional(),
    }),
    ({ path, offset, limit }) => {
      const lines = readFileSync(path, "utf-8").split("\n");
      if (lines.at(-1) === "") lines.pop();
      const o = offset ?? 0;
      const l = limit ?? lines.length;
      return lines
        .slice(o, o + l)
        .map((line, idx) => `${String(o + idx + 1).padStart(4)}| ${line}`)
        .join("\n");
    },
  ),

  write: logged(
    "write",
    "Write content to file",
    z.object({ path: z.string(), content: z.string() }),
    ({ path, content }) => {
      writeFileSync(path, content);
      return "ok";
    },
  ),

  edit: logged(
    "edit",
    "Replace old with new in file (old must be unique unless all=true)",
    z.object({
      path: z.string(),
      old: z.string(),
      new: z.string(),
      all: z.boolean().optional(),
    }),
    ({ path, old: oldStr, new: newStr, all }) => {
      const text = readFileSync(path, "utf-8");
      if (!text.includes(oldStr)) return "error: old_string not found";
      const count = text.split(oldStr).length - 1;
      if (!all && count > 1)
        return `error: old_string appears ${count} times, must be unique (use all=true)`;
      writeFileSync(
        path,
        all ? text.replaceAll(oldStr, newStr) : text.replace(oldStr, newStr),
      );
      return "ok";
    },
  ),

  glob: logged(
    "glob",
    "Find files by pattern, sorted by mtime",
    z.object({ pat: z.string(), path: z.string().optional() }),
    ({ pat, path: basePath }) => {
      const base = basePath ?? ".";
      const files = [];
      for (const match of new Glob(pat).scanSync({ cwd: resolve(base) })) {
        const full = join(base, match);
        try {
          const st = statSync(full);
          if (st.isFile()) files.push({ path: full, mtime: st.mtimeMs });
        } catch {
          files.push({ path: full, mtime: 0 });
        }
      }
      files.sort((a, b) => b.mtime - a.mtime);
      return files.map((f) => f.path).join("\n") || "none";
    },
  ),

  grep: logged(
    "grep",
    "Search files for regex pattern",
    z.object({ pat: z.string(), path: z.string().optional() }),
    ({ pat, path: searchPath }) => {
      const pattern = new RegExp(pat);
      const basePath = resolve(searchPath ?? ".");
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
    },
  ),

  bash: logged(
    "bash",
    "Run shell command",
    z.object({ cmd: z.string() }),
    async ({ cmd }) => {
      const lines = [];
      for await (const line of $`${{ raw: cmd }} 2>&1`.nothrow().lines()) {
        console.log(`  ${DIM}│ ${line}${RESET}`);
        lines.push(line);
      }
      return lines.join("\n") || "(empty)";
    },
  ),
};

function separator() {
  return `${DIM}${"─".repeat(Math.min(process.stdout.columns ?? 80, 80))}${RESET}`;
}

function renderMarkdown(text: string) {
  return text.replace(/\*\*(.+?)\*\*/g, `${BOLD}$1${RESET}`);
}

async function main() {
  console.log(
    `${BOLD}nanocode${RESET} | ${DIM}${MODEL_ID} (${OPENROUTER_KEY ? "OpenRouter" : "Anthropic"}) | ${process.cwd()}${RESET}\n`,
  );

  const messages: ModelMessage[] = [];
  const rl = require("readline").createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const ask = (): Promise<string> =>
    new Promise((resolve) => {
      rl.question(`${BOLD}${BLUE}❯${RESET} `, resolve);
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

      const result = await generateText({
        model,
        system: `Concise coding assistant. cwd: ${process.cwd()}`,
        messages,
        tools,
        maxOutputTokens: 8192,
        stopWhen: stepCountIs(10),
        onStepFinish({ text }) {
          if (text) console.log(`\n${CYAN}⏺${RESET} ${renderMarkdown(text)}`);
        },
      });

      messages.push(...result.response.messages);
      console.log();
    } catch (err: any) {
      if (err?.code === "ERR_USE_AFTER_CLOSE") break;
      console.log(`${RED}⏺ Error: ${err}${RESET}`);
    }
  }

  rl.close();
}

main();
