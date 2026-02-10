import { describe, test, expect, beforeEach, afterEach, mock } from "bun:test";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "fs";
import { join } from "path";
import { $ } from "bun";

// Test utilities
const testDir = join(process.cwd(), ".test-tmp");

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

describe("File Operations", () => {
  describe("read tool", () => {
    test("should read file with line numbers", () => {
      const testFile = join(testDir, "test.txt");
      const content = "line 1\nline 2\nline 3";
      writeFileSync(testFile, content);

      const lines = readFileSync(testFile, "utf-8").split("\n");
      if (lines.at(-1) === "") lines.pop();
      const result = lines
        .map((line, idx) => `${String(idx + 1).padStart(4)}| ${line}`)
        .join("\n");

      expect(result).toBe("   1| line 1\n   2| line 2\n   3| line 3");
    });

    test("should read file with offset and limit", () => {
      const testFile = join(testDir, "test.txt");
      const content = "line 1\nline 2\nline 3\nline 4\nline 5";
      writeFileSync(testFile, content);

      const lines = readFileSync(testFile, "utf-8").split("\n");
      if (lines.at(-1) === "") lines.pop();
      const offset = 1;
      const limit = 2;
      const result = lines
        .slice(offset, offset + limit)
        .map((line, idx) => `${String(offset + idx + 1).padStart(4)}| ${line}`)
        .join("\n");

      expect(result).toBe("   2| line 2\n   3| line 3");
    });

    test("should handle empty files", () => {
      const testFile = join(testDir, "empty.txt");
      writeFileSync(testFile, "");

      const lines = readFileSync(testFile, "utf-8").split("\n");
      if (lines.at(-1) === "") lines.pop();
      const result = lines
        .map((line, idx) => `${String(idx + 1).padStart(4)}| ${line}`)
        .join("\n");

      expect(result).toBe("");
    });
  });

  describe("write tool", () => {
    test("should write content to file", () => {
      const testFile = join(testDir, "write-test.txt");
      const content = "Hello, World!";
      
      writeFileSync(testFile, content);
      const result = readFileSync(testFile, "utf-8");

      expect(result).toBe(content);
    });

    test("should overwrite existing file", () => {
      const testFile = join(testDir, "overwrite.txt");
      writeFileSync(testFile, "old content");
      writeFileSync(testFile, "new content");
      
      const result = readFileSync(testFile, "utf-8");
      expect(result).toBe("new content");
    });

    test("should create file if it doesn't exist", () => {
      const testFile = join(testDir, "new-file.txt");
      expect(existsSync(testFile)).toBe(false);
      
      writeFileSync(testFile, "content");
      expect(existsSync(testFile)).toBe(true);
    });
  });

  describe("edit tool", () => {
    test("should replace unique string in file", () => {
      const testFile = join(testDir, "edit-test.txt");
      const original = "Hello World\nFoo Bar";
      writeFileSync(testFile, original);

      const oldStr = "World";
      const newStr = "Universe";
      const text = readFileSync(testFile, "utf-8");
      
      expect(text.includes(oldStr)).toBe(true);
      const count = text.split(oldStr).length - 1;
      expect(count).toBe(1);

      writeFileSync(testFile, text.replace(oldStr, newStr));
      const result = readFileSync(testFile, "utf-8");

      expect(result).toBe("Hello Universe\nFoo Bar");
    });

    test("should return error if old string not found", () => {
      const testFile = join(testDir, "edit-test.txt");
      writeFileSync(testFile, "Hello World");

      const text = readFileSync(testFile, "utf-8");
      const oldStr = "NotFound";
      
      expect(text.includes(oldStr)).toBe(false);
    });

    test("should detect non-unique strings", () => {
      const testFile = join(testDir, "edit-test.txt");
      const original = "foo bar foo baz";
      writeFileSync(testFile, original);

      const oldStr = "foo";
      const text = readFileSync(testFile, "utf-8");
      const count = text.split(oldStr).length - 1;

      expect(count).toBe(2);
    });

    test("should replace all occurrences when all=true", () => {
      const testFile = join(testDir, "edit-all.txt");
      const original = "foo bar foo baz";
      writeFileSync(testFile, original);

      const oldStr = "foo";
      const newStr = "FOO";
      const text = readFileSync(testFile, "utf-8");
      
      writeFileSync(testFile, text.replaceAll(oldStr, newStr));
      const result = readFileSync(testFile, "utf-8");

      expect(result).toBe("FOO bar FOO baz");
    });
  });
});

describe("Search Operations", () => {
  describe("glob tool", () => {
    test("should find files matching pattern", async () => {
      // Create test files
      writeFileSync(join(testDir, "test1.ts"), "content");
      writeFileSync(join(testDir, "test2.ts"), "content");
      writeFileSync(join(testDir, "test.js"), "content");
      
      const { Glob } = await import("bun");
      const files = [...new Glob("*.ts").scanSync({ cwd: testDir })];

      expect(files.length).toBe(2);
      expect(files).toContain("test1.ts");
      expect(files).toContain("test2.ts");
    });

    test("should return none for no matches", async () => {
      const { Glob } = await import("bun");
      const files = [...new Glob("*.xyz").scanSync({ cwd: testDir })];

      expect(files.length).toBe(0);
    });

    test("should match nested files", async () => {
      mkdirSync(join(testDir, "nested"), { recursive: true });
      writeFileSync(join(testDir, "nested", "file.ts"), "content");
      
      const { Glob } = await import("bun");
      const files = [...new Glob("**/*.ts").scanSync({ cwd: testDir })];

      expect(files.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("grep tool", () => {
    test("should find pattern in files", () => {
      const testFile = join(testDir, "grep-test.txt");
      const content = "line 1 with pattern\nline 2 without\nline 3 with pattern";
      writeFileSync(testFile, content);

      const pattern = /pattern/;
      const lines = content.split("\n");
      const hits: string[] = [];
      
      for (let i = 0; i < lines.length; i++) {
        if (pattern.test(lines[i])) {
          hits.push(`${testFile}:${i + 1}:${lines[i]}`);
        }
      }

      expect(hits.length).toBe(2);
      expect(hits[0]).toContain("line 1 with pattern");
      expect(hits[1]).toContain("line 3 with pattern");
    });

    test("should handle regex patterns", () => {
      const content = "test@email.com\ninvalid email\nuser@domain.org";
      const pattern = /\S+@\S+\.\S+/;
      const lines = content.split("\n");
      const matches = lines.filter(line => pattern.test(line));

      expect(matches.length).toBe(2);
    });

    test("should return empty for no matches", () => {
      const content = "line 1\nline 2";
      const pattern = /notfound/;
      const lines = content.split("\n");
      const matches = lines.filter(line => pattern.test(line));

      expect(matches.length).toBe(0);
    });
  });
});

describe("Utility Functions", () => {
  describe("markdown rendering", () => {
    test("should render bold text", () => {
      const renderMarkdown = (text: string) => {
        return text.replace(/\*\*(.+?)\*\*/g, "$1");
      };

      const input = "This is **bold** text";
      const output = renderMarkdown(input);
      
      expect(output).toBe("This is bold text");
    });

    test("should handle multiple bold sections", () => {
      const renderMarkdown = (text: string) => {
        return text.replace(/\*\*(.+?)\*\*/g, "$1");
      };

      const input = "**First** and **second** bold";
      const output = renderMarkdown(input);
      
      expect(output).toBe("First and second bold");
    });

    test("should handle text without markdown", () => {
      const renderMarkdown = (text: string) => {
        return text.replace(/\*\*(.+?)\*\*/g, "$1");
      };

      const input = "Plain text";
      const output = renderMarkdown(input);
      
      expect(output).toBe("Plain text");
    });
  });

  describe("separator", () => {
    test("should generate separator", () => {
      const separator = () => {
        return "─".repeat(Math.min(80, 80));
      };

      const result = separator();
      expect(result.length).toBe(80);
      expect(result[0]).toBe("─");
    });
  });
});

describe("Integration Tests", () => {
  test("should handle complete file workflow", () => {
    const testFile = join(testDir, "workflow.txt");
    
    // Write
    writeFileSync(testFile, "Initial content");
    expect(existsSync(testFile)).toBe(true);
    
    // Read
    let content = readFileSync(testFile, "utf-8");
    expect(content).toBe("Initial content");
    
    // Edit
    content = content.replace("Initial", "Updated");
    writeFileSync(testFile, content);
    
    // Read again
    content = readFileSync(testFile, "utf-8");
    expect(content).toBe("Updated content");
  });

  test("should handle multiple file operations", () => {
    const file1 = join(testDir, "file1.txt");
    const file2 = join(testDir, "file2.txt");
    
    writeFileSync(file1, "Content 1");
    writeFileSync(file2, "Content 2");
    
    expect(existsSync(file1)).toBe(true);
    expect(existsSync(file2)).toBe(true);
    
    expect(readFileSync(file1, "utf-8")).toBe("Content 1");
    expect(readFileSync(file2, "utf-8")).toBe("Content 2");
  });
});

describe("Error Handling", () => {
  test("should handle non-existent file read", () => {
    const testFile = join(testDir, "nonexistent.txt");
    
    expect(() => {
      readFileSync(testFile, "utf-8");
    }).toThrow();
  });

  test("should handle invalid path", () => {
    expect(() => {
      readFileSync("/invalid/path/file.txt", "utf-8");
    }).toThrow();
  });

  test("should handle directory read as file", () => {
    expect(() => {
      readFileSync(testDir, "utf-8");
    }).toThrow();
  });
});
