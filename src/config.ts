import { readFile, realpath, stat } from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import process from "node:process";
import { UserInputError } from "./errors.js";

type JsonObject = Record<string, unknown>;

const CONFIG_FIELDS = new Set([
  "spec",
  "contentDir",
  "outputDir",
  "markdownOutput",
  "basePath",
  "uiLocale",
  "navigation",
]);

export interface NavigationPage {
  title: string;
  slug: string;
  file: string;
  absolutePath: string;
}

export interface ProjectConfig {
  configPath: string;
  configDir: string;
  specPath: string;
  contentDir: string;
  outputDir: string;
  markdownOutput?: string;
  basePath: string;
  uiLocale: "id" | "en";
  navigation: NavigationPage[];
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function withinDirectory(root: string, target: string): boolean {
  const pathFromRoot = relative(root, target);
  return (
    pathFromRoot === "" ||
    (pathFromRoot !== ".." &&
      !pathFromRoot.startsWith(`..${sep}`) &&
      !isAbsolute(pathFromRoot))
  );
}

function nonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new UserInputError(
      `Config field "${field}" must be a non-empty string.`,
    );
  }
  return value.trim();
}

function relativeConfigPath(value: unknown, field: string): string {
  const filePath = nonEmptyString(value, field);
  if (isAbsolute(filePath) || /^[A-Za-z]:[\\/]/.test(filePath)) {
    throw new UserInputError(
      `Config field "${field}" must be relative to the config file.`,
    );
  }
  return filePath;
}

async function fileStats(filePath: string, description: string) {
  try {
    return await stat(filePath);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new UserInputError(
      `Cannot access ${description} "${filePath}": ${reason}`,
    );
  }
}

async function realPath(
  filePath: string,
  description: string,
): Promise<string> {
  try {
    return await realpath(filePath);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new UserInputError(
      `Cannot resolve ${description} "${filePath}": ${reason}`,
    );
  }
}

async function resolvedFuturePath(filePath: string): Promise<string> {
  let existingPath = filePath;
  const missingSegments: string[] = [];

  while (true) {
    try {
      const existingRealPath = await realpath(existingPath);
      return resolve(existingRealPath, ...missingSegments);
    } catch (error) {
      if (
        typeof error !== "object" ||
        error === null ||
        !("code" in error) ||
        error.code !== "ENOENT"
      ) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new UserInputError(
          `Cannot resolve output directory "${filePath}": ${reason}`,
        );
      }

      const parent = dirname(existingPath);
      if (parent === existingPath) {
        throw new UserInputError(
          `Cannot resolve output directory "${filePath}".`,
        );
      }
      missingSegments.unshift(basename(existingPath));
      existingPath = parent;
    }
  }
}

async function ensureOutputIsSeparate(
  outputDir: string,
  contentDir: string,
): Promise<void> {
  if (withinDirectory(contentDir, outputDir)) {
    throw new UserInputError(
      "Output directory must not be inside the Markdown content directory.",
    );
  }
  const outputRealPath = await resolvedFuturePath(outputDir);
  if (withinDirectory(contentDir, outputRealPath)) {
    throw new UserInputError(
      "Output directory must not resolve inside the Markdown content directory.",
    );
  }
}

async function ensureMarkdownOutputIsSeparate(
  markdownOutput: string,
  contentDir: string,
  configPath: string,
  specPath: string,
): Promise<void> {
  if (withinDirectory(contentDir, markdownOutput)) {
    throw new UserInputError(
      'Config field "markdownOutput" must not overwrite Markdown content.',
    );
  }
  const resolvedOutput = await resolvedFuturePath(markdownOutput);
  if (withinDirectory(contentDir, resolvedOutput)) {
    throw new UserInputError(
      'Config field "markdownOutput" must not resolve inside Markdown content.',
    );
  }
  if (resolvedOutput === configPath || resolvedOutput === specPath) {
    throw new UserInputError(
      'Config field "markdownOutput" must not overwrite the config or OpenAPI spec.',
    );
  }
}

function normalizeBasePath(value: unknown): string {
  if (value === undefined) {
    return "/";
  }
  const basePath = nonEmptyString(value, "basePath");
  if (
    !basePath.startsWith("/") ||
    basePath.startsWith("//") ||
    /[?#\\\s]/.test(basePath) ||
    basePath.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new UserInputError(
      'Config field "basePath" must be an absolute URL path without query, fragment, or traversal segments.',
    );
  }

  const segments = basePath.split("/").filter(Boolean);
  if (
    segments.some((segment) => !/^[A-Za-z0-9][A-Za-z0-9._~-]*$/.test(segment))
  ) {
    throw new UserInputError(
      'Config field "basePath" contains an invalid path segment.',
    );
  }
  return segments.length === 0 ? "/" : `/${segments.join("/")}`;
}

function parseNavigation(value: unknown): Array<{
  title: string;
  slug: string;
  file: string;
}> {
  if (!Array.isArray(value)) {
    throw new UserInputError('Config field "navigation" must be an array.');
  }

  const slugs = new Set<string>();
  return value.map((entry, index) => {
    const field = `navigation[${index}]`;
    if (!isObject(entry)) {
      throw new UserInputError(`Config field "${field}" must be an object.`);
    }

    const extraFields = Object.keys(entry).filter(
      (key) => !["title", "slug", "file"].includes(key),
    );
    if (extraFields.length > 0) {
      throw new UserInputError(
        `Config field "${field}" has unknown field "${extraFields[0]}".`,
      );
    }

    const title = nonEmptyString(entry.title, `${field}.title`);
    const slug = nonEmptyString(entry.slug, `${field}.slug`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new UserInputError(
        `Config field "${field}.slug" must use lowercase letters, numbers, and single hyphens.`,
      );
    }
    if (slugs.has(slug)) {
      throw new UserInputError(
        `Config has duplicate navigation slug "${slug}".`,
      );
    }
    slugs.add(slug);

    const file = relativeConfigPath(entry.file, `${field}.file`);
    if (file.includes("\\") || !file.toLowerCase().endsWith(".md")) {
      throw new UserInputError(
        `Config field "${field}.file" must be a relative Markdown path ending in .md.`,
      );
    }
    return { title, slug, file };
  });
}

export async function loadProjectConfig(
  configArgument: string,
): Promise<ProjectConfig> {
  const configPath = await realPath(
    resolve(process.cwd(), configArgument),
    "config file",
  );
  const configStat = await fileStats(configPath, "config file");
  if (!configStat.isFile()) {
    throw new UserInputError(`Config path "${configPath}" is not a file.`);
  }

  let configContents: string;
  try {
    configContents = await readFile(configPath, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new UserInputError(`Cannot read config "${configPath}": ${reason}`);
  }

  let rawConfig: unknown;
  try {
    rawConfig = JSON.parse(configContents);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new UserInputError(
      `Invalid JSON in config "${configPath}": ${reason}`,
    );
  }

  if (!isObject(rawConfig)) {
    throw new UserInputError(
      `Config "${configPath}" must contain a JSON object.`,
    );
  }

  const extraFields = Object.keys(rawConfig).filter(
    (key) => !CONFIG_FIELDS.has(key),
  );
  if (extraFields.length > 0) {
    throw new UserInputError(`Config has unknown field "${extraFields[0]}".`);
  }

  const configDir = dirname(configPath);
  const specPathInput = resolve(
    configDir,
    relativeConfigPath(rawConfig.spec, "spec"),
  );
  const specPath = await realPath(specPathInput, "OpenAPI spec");
  const specStat = await fileStats(specPath, "OpenAPI spec");
  if (!specStat.isFile()) {
    throw new UserInputError(`OpenAPI spec "${specPath}" is not a file.`);
  }

  const contentDirInput = resolve(
    configDir,
    relativeConfigPath(rawConfig.contentDir, "contentDir"),
  );
  const contentDir = await realPath(contentDirInput, "content directory");
  const contentStat = await fileStats(contentDir, "content directory");
  if (!contentStat.isDirectory()) {
    throw new UserInputError(
      `Content path "${contentDir}" is not a directory.`,
    );
  }

  const outputDir = resolve(
    configDir,
    relativeConfigPath(rawConfig.outputDir, "outputDir"),
  );
  await ensureOutputIsSeparate(outputDir, contentDir);
  try {
    const outputStat = await stat(outputDir);
    if (!outputStat.isDirectory()) {
      throw new UserInputError(
        `Output path "${outputDir}" is not a directory.`,
      );
    }
  } catch (error) {
    if (error instanceof UserInputError) {
      throw error;
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code !== "ENOENT"
    ) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new UserInputError(
        `Cannot access output directory "${outputDir}": ${reason}`,
      );
    }
  }

  const markdownOutput =
    rawConfig.markdownOutput === undefined
      ? undefined
      : resolve(
          configDir,
          relativeConfigPath(rawConfig.markdownOutput, "markdownOutput"),
        );
  if (markdownOutput !== undefined) {
    if (!markdownOutput.toLowerCase().endsWith(".md")) {
      throw new UserInputError(
        'Config field "markdownOutput" must end in .md.',
      );
    }
    await ensureMarkdownOutputIsSeparate(
      markdownOutput,
      contentDir,
      configPath,
      specPath,
    );
  }

  const locale = rawConfig.uiLocale === undefined ? "id" : rawConfig.uiLocale;
  if (locale !== "id" && locale !== "en") {
    throw new UserInputError('Config field "uiLocale" must be "id" or "en".');
  }

  const navigationEntries = parseNavigation(rawConfig.navigation);
  const navigation: NavigationPage[] = [];
  for (const entry of navigationEntries) {
    const candidatePath = resolve(contentDir, entry.file);
    if (!withinDirectory(contentDir, candidatePath)) {
      throw new UserInputError(
        `Navigation file "${entry.file}" escapes the content directory.`,
      );
    }
    const absolutePath = await realPath(
      candidatePath,
      `navigation file "${entry.file}"`,
    );
    if (!withinDirectory(contentDir, absolutePath)) {
      throw new UserInputError(
        `Navigation file "${entry.file}" resolves outside the content directory.`,
      );
    }
    const pageStat = await fileStats(
      absolutePath,
      `navigation file "${entry.file}"`,
    );
    if (!pageStat.isFile()) {
      throw new UserInputError(
        `Navigation file "${entry.file}" is not a file.`,
      );
    }
    navigation.push({ ...entry, absolutePath });
  }

  return {
    configPath,
    configDir,
    specPath,
    contentDir,
    outputDir,
    ...(markdownOutput === undefined ? {} : { markdownOutput }),
    basePath: normalizeBasePath(rawConfig.basePath),
    uiLocale: locale,
    navigation,
  };
}

export async function resolveOutputDirectory(
  config: ProjectConfig,
  outputOverride?: string,
): Promise<string> {
  if (outputOverride === undefined) {
    return config.outputDir;
  }
  if (outputOverride.trim() === "") {
    throw new UserInputError('Option "--out" requires a directory path.');
  }
  const outputDir = resolve(config.configDir, outputOverride);
  await ensureOutputIsSeparate(outputDir, config.contentDir);
  return outputDir;
}

export function isPathWithin(root: string, target: string): boolean {
  return withinDirectory(root, target);
}

export function toPosixPath(filePath: string): string {
  return filePath.split(sep).join("/");
}
