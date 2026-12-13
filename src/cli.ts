#!/usr/bin/env node

import { readFileSync } from "node:fs";
import process from "node:process";
import { UserInputError } from "./errors.js";
import { buildProject, validateProject } from "./site.js";

const HELP = `Usage: openapi-doc <command> [options]

Commands:
  validate  Validate config, OpenAPI spec, Markdown pages, and local links
  build     Validate inputs and generate the static documentation site

Options:
  -c, --config <path>  Config JSON file
  --out <directory>    Override output directory for build
  -h, --help           Show this help
  -v, --version        Show the package version

All paths in the config are relative to the config file. A relative --out path
is also resolved from the config file directory.
`;

class CliUsageError extends Error {}

type Command = "validate" | "build";

interface CliOptions {
  command: Command;
  configPath: string;
  outputOverride?: string;
}

function packageVersion(): string {
  const packageJsonUrl = new URL("../package.json", import.meta.url);
  const manifest: unknown = JSON.parse(readFileSync(packageJsonUrl, "utf8"));

  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("version" in manifest) ||
    typeof manifest.version !== "string"
  ) {
    throw new Error("The package manifest does not contain a valid version.");
  }

  return manifest.version;
}

function parseArguments(args: string[]): CliOptions | "help" | "version" {
  if (
    args.length === 0 ||
    args[0] === "--help" ||
    args[0] === "-h" ||
    args[0] === "help"
  ) {
    return "help";
  }
  if (
    args.length === 1 &&
    (args[0] === "--version" || args[0] === "-v" || args[0] === "version")
  ) {
    return "version";
  }
  if (args.includes("--help") || args.includes("-h")) {
    return "help";
  }

  const command = args[0];
  if (command !== "validate" && command !== "build") {
    throw new CliUsageError(`Unknown command "${command}".`);
  }

  let configPath: string | undefined;
  let outputOverride: string | undefined;
  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];
    if (option === "--config" || option === "-c") {
      if (configPath !== undefined) {
        throw new CliUsageError(
          'Option "--config" may only be specified once.',
        );
      }
      const value = args[index + 1];
      if (value === undefined || value.startsWith("-")) {
        throw new CliUsageError(`Option "${option}" requires a file path.`);
      }
      configPath = value;
      index += 1;
    } else if (option === "--out") {
      if (command !== "build") {
        throw new CliUsageError(
          'Option "--out" is only available for the build command.',
        );
      }
      if (outputOverride !== undefined) {
        throw new CliUsageError('Option "--out" may only be specified once.');
      }
      const value = args[index + 1];
      if (value === undefined || value.startsWith("-")) {
        throw new CliUsageError('Option "--out" requires a directory path.');
      }
      outputOverride = value;
      index += 1;
    } else {
      throw new CliUsageError(`Unknown option "${option}".`);
    }
  }

  if (configPath === undefined) {
    throw new CliUsageError(
      `The ${command} command requires "--config <path>".`,
    );
  }
  return {
    command,
    configPath,
    ...(outputOverride === undefined ? {} : { outputOverride }),
  };
}

function printWarnings(warnings: string[]): void {
  for (const warning of warnings) {
    process.stderr.write(`Warning: ${warning}\n`);
  }
}

async function main(args: string[]): Promise<void> {
  try {
    const options = parseArguments(args);
    if (options === "help") {
      process.stdout.write(HELP);
      return;
    }
    if (options === "version") {
      process.stdout.write(`${packageVersion()}\n`);
      return;
    }

    if (options.command === "validate") {
      const result = await validateProject(options.configPath);
      printWarnings(result.warnings);
      process.stdout.write(
        `Valid: ${result.model.api.title} ${result.model.api.version} — ${result.model.operations.length} operations, ${result.model.schemas.length} schemas, ${result.model.guides.length} guides.\n`,
      );
      return;
    }

    const result = await buildProject(
      options.configPath,
      options.outputOverride,
    );
    printWarnings(result.warnings);
    process.stdout.write(
      `Built static documentation: ${result.outputDirectory}\n`,
    );
    if (result.markdownFile !== undefined) {
      process.stdout.write(
        `Generated OpenAPI Markdown: ${result.markdownFile}\n`,
      );
    }
  } catch (error) {
    if (error instanceof CliUsageError) {
      process.stderr.write(
        `${error.message}\nRun "openapi-doc --help" for usage.\n`,
      );
      process.exitCode = 2;
      return;
    }
    if (error instanceof UserInputError) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

await main(process.argv.slice(2));
