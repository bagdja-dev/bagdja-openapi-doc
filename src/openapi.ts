import { validate } from "@scalar/openapi-parser";
import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, extname, isAbsolute, relative, resolve } from "node:path";
import { parseDocument } from "yaml";
import { isPathWithin, toPosixPath, type ProjectConfig } from "./config.js";
import { UserInputError } from "./errors.js";

type JsonObject = Record<string, unknown>;

interface ParsedFile {
  path: string;
  document: unknown;
}

export interface OpenApiData {
  specification: JsonObject;
  openapiVersion: string;
  referenceDocuments: Array<{ path: string; document: unknown }>;
}

interface Reference {
  value: unknown;
  location: string;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function readText(filePath: string, context: string): Promise<string> {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    throw new UserInputError(
      `Cannot read ${context} "${filePath}": ${errorText(error)}`,
    );
  }
}

function assertAcyclic(value: unknown, filePath: string): void {
  const active = new WeakSet<object>();
  const completed = new WeakSet<object>();
  const stack: Array<{ value: unknown; exit: boolean }> = [
    { value, exit: false },
  ];

  while (stack.length > 0) {
    const current = stack.pop();
    if (
      current === undefined ||
      typeof current.value !== "object" ||
      current.value === null
    ) {
      continue;
    }

    if (current.exit) {
      active.delete(current.value);
      completed.add(current.value);
      continue;
    }
    if (active.has(current.value)) {
      throw new UserInputError(
        `YAML aliases in "${filePath}" create a cyclic object; use OpenAPI $ref for recursive schemas.`,
      );
    }
    if (completed.has(current.value)) {
      continue;
    }

    active.add(current.value);
    stack.push({ value: current.value, exit: true });
    const children = Array.isArray(current.value)
      ? current.value
      : Object.values(current.value);
    for (const child of children) {
      stack.push({ value: child, exit: false });
    }
  }
}

function parseText(text: string, filePath: string): unknown {
  const extension = extname(filePath).toLowerCase();
  const looksLikeJson =
    extension === ".json" || (extension === "" && /^\s*\{/.test(text));

  let value: unknown;
  if (looksLikeJson) {
    try {
      value = JSON.parse(text);
    } catch (error) {
      throw new UserInputError(
        `Invalid JSON in "${filePath}": ${errorText(error)}`,
      );
    }
  } else {
    const document = parseDocument(text, {
      uniqueKeys: true,
    });
    if (document.errors.length > 0) {
      const details = document.errors
        .map((error) => {
          const position = error.linePos?.[0];
          const prefix = position ? `${position.line}:${position.col}: ` : "";
          return `${prefix}${error.message}`;
        })
        .join("\n");
      throw new UserInputError(`Invalid YAML in "${filePath}":\n${details}`);
    }
    try {
      value = document.toJS({ maxAliasCount: 100 });
    } catch (error) {
      throw new UserInputError(
        `Cannot resolve YAML aliases in "${filePath}": ${errorText(error)}`,
      );
    }
  }

  assertAcyclic(value, filePath);
  return value;
}

async function readStructuredFile(
  filePath: string,
  context: string,
): Promise<unknown> {
  return parseText(await readText(filePath, context), filePath);
}

function collectReferences(document: unknown): Reference[] {
  const references: Reference[] = [];
  const visited = new WeakSet<object>();
  const stack: Array<{ value: unknown; location: string }> = [
    { value: document, location: "$" },
  ];

  while (stack.length > 0) {
    const current = stack.pop();
    if (
      current === undefined ||
      typeof current.value !== "object" ||
      current.value === null
    ) {
      continue;
    }
    if (visited.has(current.value)) {
      continue;
    }
    visited.add(current.value);

    if (!Array.isArray(current.value)) {
      if (isObject(current.value) && Object.hasOwn(current.value, "$ref")) {
        references.push({
          value: current.value.$ref,
          location: `${current.location}.$ref`,
        });
      }
      const entries = Object.entries(current.value);
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const entry = entries[index];
        if (entry !== undefined) {
          stack.push({
            value: entry[1],
            location: `${current.location}.${entry[0]}`,
          });
        }
      }
      continue;
    }

    for (let index = current.value.length - 1; index >= 0; index -= 1) {
      stack.push({
        value: current.value[index],
        location: `${current.location}[${index}]`,
      });
    }
  }
  return references;
}

function decodeFragment(fragment: string, ref: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    throw new UserInputError(
      `OpenAPI $ref "${ref}" has an invalid URI fragment.`,
    );
  }
}

function pointerTarget(
  document: unknown,
  rawFragment: string,
  ref: string,
): {
  found: boolean;
  value?: unknown;
} {
  const fragment = decodeFragment(rawFragment, ref);
  if (fragment === "") {
    return { found: true, value: document };
  }

  if (!fragment.startsWith("/")) {
    const pending = [document];
    const visited = new WeakSet<object>();
    while (pending.length > 0) {
      const current = pending.pop();
      if (
        typeof current !== "object" ||
        current === null ||
        visited.has(current)
      ) {
        continue;
      }
      visited.add(current);
      if (
        isObject(current) &&
        (current.$anchor === fragment || current.$dynamicAnchor === fragment)
      ) {
        return { found: true, value: current };
      }
      const values = Array.isArray(current) ? current : Object.values(current);
      for (const value of values) {
        pending.push(value);
      }
    }
    return { found: false };
  }

  let current: unknown = document;
  for (const encodedSegment of fragment.slice(1).split("/")) {
    if (/~(?![01])/.test(encodedSegment)) {
      throw new UserInputError(
        `OpenAPI $ref "${ref}" has an invalid JSON Pointer.`,
      );
    }
    const segment = encodedSegment.replace(/~1/g, "/").replace(/~0/g, "~");

    if (Array.isArray(current) && /^(0|[1-9]\d*)$/.test(segment)) {
      current = current[Number(segment)];
    } else if (isObject(current) && Object.hasOwn(current, segment)) {
      current = current[segment];
    } else {
      return { found: false };
    }
    if (current === undefined) {
      return { found: false };
    }
  }
  return { found: true, value: current };
}

async function resolveReferenceFile(
  currentFile: string,
  filePart: string,
  projectRoot: string,
  ref: string,
): Promise<string> {
  if (
    /^[A-Za-z][A-Za-z0-9+.-]*:/.test(filePart) ||
    filePart.startsWith("//") ||
    isAbsolute(filePart) ||
    /^[A-Za-z]:[\\/]/.test(filePart) ||
    filePart.includes("?")
  ) {
    throw new UserInputError(
      `OpenAPI $ref "${ref}" must use a local relative file path; network and absolute references are not allowed.`,
    );
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(filePart);
  } catch {
    throw new UserInputError(`OpenAPI $ref "${ref}" has an invalid file path.`);
  }

  const candidate = resolve(dirname(currentFile), decodedPath);
  if (!isPathWithin(projectRoot, candidate)) {
    throw new UserInputError(
      `OpenAPI $ref "${ref}" escapes the directory containing the config file.`,
    );
  }

  let targetPath: string;
  try {
    targetPath = await realpath(candidate);
  } catch (error) {
    throw new UserInputError(
      `Cannot resolve OpenAPI $ref "${ref}": ${errorText(error)}`,
    );
  }
  if (!isPathWithin(projectRoot, targetPath)) {
    throw new UserInputError(
      `OpenAPI $ref "${ref}" resolves outside the directory containing the config file.`,
    );
  }

  let targetStat;
  try {
    targetStat = await stat(targetPath);
  } catch (error) {
    throw new UserInputError(
      `Cannot access OpenAPI $ref "${ref}": ${errorText(error)}`,
    );
  }
  if (!targetStat.isFile()) {
    throw new UserInputError(`OpenAPI $ref "${ref}" does not point to a file.`);
  }
  return targetPath;
}

async function validateReferences(
  rootFile: string,
  rootDocument: JsonObject,
  projectRoot: string,
): Promise<ParsedFile[]> {
  const documents = new Map<string, unknown>([[rootFile, rootDocument]]);
  const pending = [rootFile];

  while (pending.length > 0) {
    const currentFile = pending.pop();
    if (currentFile === undefined) {
      continue;
    }
    const currentDocument = documents.get(currentFile);
    for (const reference of collectReferences(currentDocument)) {
      if (
        typeof reference.value !== "string" ||
        reference.value.trim() === ""
      ) {
        throw new UserInputError(
          `${currentFile}: ${reference.location} must be a non-empty string.`,
        );
      }

      const ref = reference.value;
      const hashIndex = ref.indexOf("#");
      const filePart = hashIndex < 0 ? ref : ref.slice(0, hashIndex);
      const fragment = hashIndex < 0 ? "" : ref.slice(hashIndex + 1);
      const targetFile =
        filePart === ""
          ? currentFile
          : await resolveReferenceFile(currentFile, filePart, projectRoot, ref);
      let targetDocument = documents.get(targetFile);
      if (targetDocument === undefined) {
        targetDocument = await readStructuredFile(
          targetFile,
          "referenced OpenAPI file",
        );
        documents.set(targetFile, targetDocument);
        pending.push(targetFile);
      }

      const target = pointerTarget(targetDocument, fragment, ref);
      if (!target.found) {
        throw new UserInputError(
          `${currentFile}: ${reference.location} points to a missing target ("${ref}").`,
        );
      }
    }
  }

  return [...documents.entries()]
    .filter(([filePath]) => filePath !== rootFile)
    .map(([filePath, document]) => ({
      path: toPosixPath(relative(projectRoot, filePath)),
      document,
    }));
}

function validateOpenApiMetadata(specification: JsonObject): string {
  const version = specification.openapi;
  if (typeof version !== "string" || !/^3\.(0|1)\.\d+$/.test(version)) {
    throw new UserInputError(
      'OpenAPI field "openapi" must be a supported 3.0.x or 3.1.x version.',
    );
  }

  if (!isObject(specification.info)) {
    throw new UserInputError('OpenAPI field "info" must be an object.');
  }
  if (
    typeof specification.info.title !== "string" ||
    specification.info.title.trim() === ""
  ) {
    throw new UserInputError(
      'OpenAPI field "info.title" must be a non-empty string.',
    );
  }
  if (
    typeof specification.info.version !== "string" ||
    specification.info.version.trim() === ""
  ) {
    throw new UserInputError(
      'OpenAPI field "info.version" must be a non-empty string.',
    );
  }

  const declaredTags = specification.tags;
  if (Array.isArray(declaredTags)) {
    const names = new Set<string>();
    for (const [index, tag] of declaredTags.entries()) {
      if (
        !isObject(tag) ||
        typeof tag.name !== "string" ||
        tag.name.trim() === ""
      ) {
        throw new UserInputError(
          `OpenAPI field "tags[${index}].name" must be a non-empty string.`,
        );
      }
      if (names.has(tag.name)) {
        throw new UserInputError(`OpenAPI has duplicate tag "${tag.name}".`);
      }
      names.add(tag.name);
    }
  }

  const paths = specification.paths;
  if (isObject(paths)) {
    const operationIds = new Map<string, string>();
    const methods = new Set([
      "get",
      "put",
      "post",
      "delete",
      "options",
      "head",
      "patch",
      "trace",
    ]);

    for (const [path, pathItem] of Object.entries(paths)) {
      if (!isObject(pathItem)) {
        continue;
      }
      for (const [method, operation] of Object.entries(pathItem)) {
        if (!methods.has(method.toLowerCase()) || !isObject(operation)) {
          continue;
        }
        if (typeof operation.operationId !== "string") {
          continue;
        }
        const previous = operationIds.get(operation.operationId);
        if (previous !== undefined) {
          throw new UserInputError(
            `Duplicate operationId "${operation.operationId}" at ${method.toUpperCase()} ${path}; first used at ${previous}.`,
          );
        }
        operationIds.set(
          operation.operationId,
          `${method.toUpperCase()} ${path}`,
        );
      }
    }
  }

  return version;
}

export async function loadOpenApi(config: ProjectConfig): Promise<OpenApiData> {
  const extension = extname(config.specPath).toLowerCase();
  if (![".json", ".yaml", ".yml"].includes(extension)) {
    throw new UserInputError(
      `OpenAPI spec "${config.specPath}" must use a .json, .yaml, or .yml extension.`,
    );
  }

  const parsed = await readStructuredFile(config.specPath, "OpenAPI spec");
  if (!isObject(parsed)) {
    throw new UserInputError(
      `OpenAPI spec "${config.specPath}" must be an object.`,
    );
  }

  const openapiVersion = validateOpenApiMetadata(parsed);
  const referenceDocuments = await validateReferences(
    config.specPath,
    parsed,
    config.configDir,
  );
  const result = await validate(parsed);
  const errors = (result.errors ?? []).filter(
    (error) => error.code !== "EXTERNAL_REFERENCE_NOT_FOUND",
  );
  if (
    errors.length > 0 ||
    (!result.valid && (result.errors ?? []).length === 0)
  ) {
    const details =
      errors.length > 0
        ? errors
            .map((error) => {
              const location = Array.isArray(error.path)
                ? error.path.join(".")
                : error.path;
              return `${location ? `${location}: ` : ""}${error.message}`;
            })
            .join("\n")
        : "The OpenAPI validator rejected the document.";
    throw new UserInputError(`OpenAPI validation failed:\n${details}`);
  }

  return {
    specification: parsed,
    openapiVersion,
    referenceDocuments,
  };
}
