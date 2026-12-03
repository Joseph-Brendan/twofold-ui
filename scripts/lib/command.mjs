const WINDOWS_SHELL_COMMANDS = new Set(["pnpm", "npm", "npx"]);
const UNSAFE_WINDOWS_ARGUMENT = /[\s"&|<>^]/;
const WINDOWS_ABSOLUTE_PATH = /^(?:[A-Za-z]:[\\/]|\\\\)/;

export function buildCommand(commandName, args, options = {}) {
  const platform = options.platform ?? process.platform;
  const commandArgs = args.map((arg) => String(arg));

  if (platform !== "win32" || !WINDOWS_SHELL_COMMANDS.has(commandName)) {
    return { file: commandName, args: commandArgs };
  }

  for (const arg of commandArgs) {
    if (UNSAFE_WINDOWS_ARGUMENT.test(arg) || WINDOWS_ABSOLUTE_PATH.test(arg)) {
      throw new Error(
        "A Windows shell command cannot receive a path, a space, or a shell character. Run the command in the target folder instead.",
      );
    }
  }

  return {
    file: "cmd.exe",
    args: ["/d", "/s", "/c", `${commandName}.cmd ${commandArgs.join(" ")}`],
  };
}

export function buildPnpmPackCommand(options = {}) {
  return buildCommand("pnpm", ["pack", "--json"], options);
}
