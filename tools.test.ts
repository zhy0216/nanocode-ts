import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { z } from "zod";
import { tool } from "ai";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "fs";
import { join, resolve } from "path";
import { Glob } from "bun";

const testDir = join(process.cwd(), ".test-tools-tmp");

beforeEach(() => {
  if (existsSync(testDir)) {
    rmSync(testDir, { recursive: true, force: true });
  }
  mkdirSync(testDir, { recursive: true });
});

afterEach(() => {
  if (existsSync(testDir)) {
    rmSync(testDir, { recursive: true, force: true });
  }
});

// Mock implementation of the logged function from nanocode.ts
function createTool<T extends z.ZodType>(
  name: string,
  description: string,
  inputSchema: T,
  fn: (args: z.infer<T>) => string | Promise<string>
) {
  return tool({
    description,
    inputSchema,
    execute: async (args: z.infer<T>) => {
      try {
        return await fn(args);
      } catch (err) {
        return `error: ${err}`;
      }
    },
  });
}

describe("Tool Implementations", () => {
  describe("read tool schema", () => {
    test("should validate read tool input", () => {
      const schema = z.object({
        path: z.string(),
        offset: z.number().optional(),
        limit: z.number().optional(),
      });

      const validInput = { path: "/test/file.txt" };
      expect(() => schema.parse(validInput)).not.toThrow();

      const withOptions = { path: "/test/file.txt", offset: 10, limit: 5 };
      expect(() => schema.parse(withOptions)).not.toThrow();
    });

    test("should reject invalid read input", () => {
      const schema = z.object({
        path: z.string(),
        offset: z.number().optional(),
        limit: z.number().optional(),
      });

      expect(() => schema.parse({ path: 123 })).toThrow();
      expect(() => schema.parse({})).toThrow();
    });
  });

  describe("write tool schema", () => {
    test("should validate write tool input", () => {
      const schema = z.object({ 
        path: z.string(), 
        content: z.string() 
      });

      const validInput = { path: "/test/file.txt", content: "hello" };
      expect(() => schema.parse(validInput)).not.toThrow();
    });

    test("should reject invalid write input", () => {
      const schema = z.object({ 
        path: z.string(), 
        content: z.string() 
      });

      expect(() => schema.parse({ path: "/test/file.txt" })).toThrow();
      expect(() => schema.parse({ content: "hello" })).toThrow();
    });
  });

  describe("edit tool schema", () => {
    test("should validate edit tool input", () => {
      const schema = z.object({
        path: z.string(),
        old: z.string(),
        new: z.string(),
        all: z.boolean().optional(),
      });

      const validInput = { 
        path: "/test/file.txt", 
        old: "foo", 
        new: "bar" 
      };
      expect(() => schema.parse(validInput)).not.toThrow();

      const withAll = { 
        path: "/test/file.txt", 
        old: "foo", 
        new: "bar", 
        all: true 
      };
      expect(() => schema.parse(withAll)).not.toThrow();
    });
  });

  describe("glob tool schema", () => {
    test("should validate glob tool input", () => {
      const schema = z.object({ 
        pat: z.string(), 
        path: z.string().optional() 
      });

      const validInput = { pat: "*.ts" };
      expect(() => schema.parse(validInput)).not.toThrow();

      const withPath = { pat: "*.ts", path: "/test/dir" };
      expect(() => schema.parse(withPath)).not.toThrow();
    });
  });

  describe("grep tool schema", () => {
    test("should validate grep tool input", () => {
      const schema = z.object({ 
        pat: z.string(), 
        path: z.string().optional() 
      });

      const validInput = { pat: "pattern" };
      expect(() => schema.parse(validInput)).not.toThrow();
    });
  });

  describe("bash tool schema", () => {
    test("should validate bash tool input", () => {
      const schema = z.object({ cmd: z.string() });

      const validInput = { cmd: "echo hello" };
      expect(() => schema.parse(validInput)).not.toThrow();
    });

    test("should reject invalid bash input", () => {
      const schema = z.object({ cmd: z.string() });

      expect(() => schema.parse({})).toThrow();
      expect(() => schema.parse({ cmd: 123 })).toThrow();
    });
  });
});

describe("Tool Execution Logic", () => {
  describe("read implementation", () => {
    test("should execute read operation", async () => {
      const testFile = join(testDir, "read.txt");
      writeFileSync(testFile, "line 1\nline 2\nline 3");

      const readFn = ({ path, offset, limit }: any) => {
        const lines = readFileSync(path, "utf-8").split("\n");
        if (lines.at(-1) === "") lines.pop();
        const o = offset ?? 0;
        const l = limit ?? lines.length;
        return lines
          .slice(o, o + l)
          .map((line, idx) => `${String(o + idx + 1).padStart(4)}| ${line}`)
          .join("\n");
      };

      const result = readFn({ path: testFile });
      expect(result).toContain("   1| line 1");
      expect(result).toContain("   2| line 2");
    });

    test("should handle read with pagination", async () => {
      const testFile = join(testDir, "paginated.txt");
      writeFileSync(testFile, "1\n2\n3\n4\n5\n6\n7\n8\n9\n10");

      const readFn = ({ path, offset, limit }: any) => {
        const lines = readFileSync(path, "utf-8").split("\n");
        if (lines.at(-1) === "") lines.pop();
        const o = offset ?? 0;
        const l = limit ?? lines.length;
        return lines
          .slice(o, o + l)
          .map((line, idx) => `${String(o + idx + 1).padStart(4)}| ${line}`)
          .join("\n");
      };

      const result = readFn({ path: testFile, offset: 5, limit: 3 });
      expect(result).toContain("   6| 6");
      expect(result).toContain("   7| 7");
      expect(result).toContain("   8| 8");
    });
  });

  describe("write implementation", () => {
    test("should execute write operation", async () => {
      const testFile = join(testDir, "write.txt");
      
      const writeFn = ({ path, content }: any) => {
        writeFileSync(path, content);
        return "ok";
      };

      const result = writeFn({ path: testFile, content: "test content" });
      expect(result).toBe("ok");
      expect(readFileSync(testFile, "utf-8")).toBe("test content");
    });
  });

  describe("edit implementation", () => {
    test("should execute edit with unique match", async () => {
      const testFile = join(testDir, "edit.txt");
      writeFileSync(testFile, "Hello World");

      const editFn = ({ path, old: oldStr, new: newStr, all }: any) => {
        const text = readFileSync(path, "utf-8");
        if (!text.includes(oldStr)) return "error: old_string not found";
        const count = text.split(oldStr).length - 1;
        if (!all && count > 1)
          return `error: old_string appears ${count} times, must be unique (use all=true)`;
        writeFileSync(
          path,
          all ? text.replaceAll(oldStr, newStr) : text.replace(oldStr, newStr)
        );
        return "ok";
      };

      const result = editFn({ path: testFile, old: "World", new: "Universe" });
      expect(result).toBe("ok");
      expect(readFileSync(testFile, "utf-8")).toBe("Hello Universe");
    });

    test("should handle non-unique matches", async () => {
      const testFile = join(testDir, "edit-multi.txt");
      writeFileSync(testFile, "foo bar foo baz");

      const editFn = ({ path, old: oldStr, new: newStr, all }: any) => {
        const text = readFileSync(path, "utf-8");
        if (!text.includes(oldStr)) return "error: old_string not found";
        const count = text.split(oldStr).length - 1;
        if (!all && count > 1)
          return `error: old_string appears ${count} times, must be unique (use all=true)`;
        writeFileSync(
          path,
          all ? text.replaceAll(oldStr, newStr) : text.replace(oldStr, newStr)
        );
        return "ok";
      };

      const result = editFn({ path: testFile, old: "foo", new: "FOO" });
      expect(result).toContain("appears 2 times");
    });

    test("should handle all=true for multiple matches", async () => {
      const testFile = join(testDir, "edit-all.txt");
      writeFileSync(testFile, "foo bar foo baz");

      const editFn = ({ path, old: oldStr, new: newStr, all }: any) => {
        const text = readFileSync(path, "utf-8");
        if (!text.includes(oldStr)) return "error: old_string not found";
        const count = text.split(oldStr).length - 1;
        if (!all && count > 1)
          return `error: old_string appears ${count} times, must be unique (use all=true)`;
        writeFileSync(
          path,
          all ? text.replaceAll(oldStr, newStr) : text.replace(oldStr, newStr)
        );
        return "ok";
      };

      const result = editFn({ path: testFile, old: "foo", new: "FOO", all: true });
      expect(result).toBe("ok");
      expect(readFileSync(testFile, "utf-8")).toBe("FOO bar FOO baz");
    });
  });

  describe("glob implementation", () => {
    test("should execute glob pattern", async () => {
      writeFileSync(join(testDir, "file1.ts"), "content");
      writeFileSync(join(testDir, "file2.ts"), "content");
      writeFileSync(join(testDir, "file3.js"), "content");

      const globFn = ({ pat, path: basePath }: any) => {
        const base = basePath ?? ".";
        const files = [...new Glob(pat).scanSync({ cwd: resolve(base) })];
        return files.join("\n") || "none";
      };

      const result = globFn({ pat: "*.ts", path: testDir });
      expect(result).toContain("file1.ts");
      expect(result).toContain("file2.ts");
      expect(result).not.toContain("file3.js");
    });

    test("should handle no matches", async () => {
      const globFn = ({ pat, path: basePath }: any) => {
        const base = basePath ?? ".";
        const files = [...new Glob(pat).scanSync({ cwd: resolve(base) })];
        return files.join("\n") || "none";
      };

      const result = globFn({ pat: "*.nonexistent", path: testDir });
      expect(result).toBe("none");
    });
  });
});

describe("Edge Cases", () => {
  test("should handle very long lines", () => {
    const testFile = join(testDir, "long-line.txt");
    const longLine = "a".repeat(10000);
    writeFileSync(testFile, longLine);

    const content = readFileSync(testFile, "utf-8");
    expect(content.length).toBe(10000);
  });

  test("should handle special characters", () => {
    const testFile = join(testDir, "special.txt");
    const content = "Special: !@#$%^&*()_+-=[]{}|;:',.<>?/~`";
    writeFileSync(testFile, content);

    const result = readFileSync(testFile, "utf-8");
    expect(result).toBe(content);
  });

  test("should handle unicode characters", () => {
    const testFile = join(testDir, "unicode.txt");
    const content = "Hello 世界 🌍 مرحبا שלום";
    writeFileSync(testFile, content);

    const result = readFileSync(testFile, "utf-8");
    expect(result).toBe(content);
  });

  test("should handle empty string replacement", () => {
    const testFile = join(testDir, "empty-replace.txt");
    writeFileSync(testFile, "Hello World");

    const text = readFileSync(testFile, "utf-8");
    writeFileSync(testFile, text.replace("World", ""));
    
    const result = readFileSync(testFile, "utf-8");
    expect(result).toBe("Hello ");
  });
});

describe("Performance", () => {
  test("should handle large files efficiently", () => {
    const testFile = join(testDir, "large.txt");
    const lines = Array.from({ length: 1000 }, (_, i) => `Line ${i + 1}`);
    writeFileSync(testFile, lines.join("\n"));

    const start = Date.now();
    const content = readFileSync(testFile, "utf-8").split("\n");
    const end = Date.now();

    expect(content.length).toBe(1000);
    expect(end - start).toBeLessThan(100); // Should be very fast
  });

  test("should handle many small files", () => {
    const fileCount = 100;
    for (let i = 0; i < fileCount; i++) {
      writeFileSync(join(testDir, `file${i}.txt`), `content ${i}`);
    }

    const files = [...new Glob("*.txt").scanSync({ cwd: testDir })];
    expect(files.length).toBe(fileCount);
  });
});
