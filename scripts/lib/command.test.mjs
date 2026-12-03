import { describe, expect, it } from "vitest";
import { buildCommand, buildPnpmPackCommand } from "./command.mjs";

const windowsPath = "C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\x";
const spacedPath = "twofold smoke é-abc";

describe("shared command builder", () => {
  it("keeps a Windows path exact with no quote marks", () => {
    const command = buildCommand("node", [windowsPath], {
      platform: "win32",
    });

    expect(command).toEqual({ file: "node", args: [windowsPath] });
    expect(command.args[0]).toBe(windowsPath);
    expect(command.args[0]).not.toContain('"');
  });

  it("keeps a path with a space and a non-English letter exact", () => {
    const command = buildCommand("node", [spacedPath], {
      platform: "win32",
    });

    expect(command).toEqual({ file: "node", args: [spacedPath] });
    expect(command.args[0]).toBe(spacedPath);
    expect(command.args[0]).toContain(" ");
    expect(command.args[0]).toContain("é");
    expect(command.args[0]).not.toContain('"');
  });

  it("keeps POSIX arguments as an array with no quote marks", () => {
    const command = buildCommand("pnpm", ["pack", "--json"], {
      platform: "linux",
    });

    expect(command).toEqual({ file: "pnpm", args: ["pack", "--json"] });
  });

  it("runs pnpm pack without a destination path on Windows", () => {
    const command = buildPnpmPackCommand({ platform: "win32" });

    expect(command.file).toBe("cmd.exe");
    expect(command.args.slice(0, 3)).toEqual(["/d", "/s", "/c"]);
    expect(command.args[3]).toBe("pnpm.cmd pack --json");
    expect(command.args[3]).not.toContain('"');
    expect(command.args[3]).not.toContain(windowsPath);
  });

  it("refuses a path argument for a Windows shell command", () => {
    expect(() =>
      buildCommand("pnpm", ["pack", "--pack-destination", windowsPath], {
        platform: "win32",
      }),
    ).toThrow(
      "A Windows shell command cannot receive a path, a space, or a shell character.",
    );
  });
});
