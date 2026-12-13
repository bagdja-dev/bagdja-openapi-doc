import { createHash, randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, posix, relative } from "node:path";
import {
  loadProjectConfig,
  resolveOutputDirectory,
  type ProjectConfig,
  toPosixPath,
} from "./config.js";
import { UserInputError } from "./errors.js";
import { loadGuides, type GuideDocument } from "./markdown.js";
import { loadOpenApi, type OpenApiData } from "./openapi.js";
import { renderOpenApiMarkdown } from "./openapi-markdown.js";
import { renderGuides } from "./render-markdown.js";

type JsonObject = Record<string, unknown>;

interface ApiOperation {
  anchor: string;
  method: string;
  path: string;
  sourceFile: string;
  tags: string[];
  deprecated: boolean;
  operationId?: string;
  summary?: string;
  description?: string;
}

export interface DocumentationModel {
  schemaVersion: 1;
  basePath: string;
  specPath: string;
  uiLocale: "id" | "en";
  api: {
    title: string;
    version: string;
    openapiVersion: string;
    description?: string;
    tags: Array<{ name: string; description?: string }>;
  };
  operations: ApiOperation[];
  schemas: string[];
  guides: Array<GuideDocument & { html: string }>;
  specification: JsonObject;
  referenceDocuments: OpenApiData["referenceDocuments"];
}

export interface ValidatedProject {
  config: ProjectConfig;
  model: DocumentationModel;
  warnings: string[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function fallbackAnchor(method: string, path: string): string {
  const pathSlug =
    path
      .toLowerCase()
      .replace(/[{}]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "root";
  const digest = createHash("sha256")
    .update(`${method.toUpperCase()} ${path}`)
    .digest("hex")
    .slice(0, 8);
  return `${method.toLowerCase()}-${pathSlug}-${digest}`;
}

interface ResolvedReference {
  value: unknown;
  file: string;
}

function referenceDocument(
  file: string,
  specPath: string,
  specification: JsonObject,
  referenceDocuments: OpenApiData["referenceDocuments"],
): unknown {
  if (file === specPath) {
    return specification;
  }
  return referenceDocuments.find((document) => document.path === file)
    ?.document;
}

function resolveReference(
  ref: string,
  fromFile: string,
  specPath: string,
  specification: JsonObject,
  referenceDocuments: OpenApiData["referenceDocuments"],
): ResolvedReference | undefined {
  if (
    /^[A-Za-z][A-Za-z0-9+.-]*:/.test(ref) ||
    ref.startsWith("//") ||
    ref.includes("?")
  ) {
    return undefined;
  }
  const hashIndex = ref.indexOf("#");
  const rawPath = hashIndex < 0 ? ref : ref.slice(0, hashIndex);
  const rawFragment = hashIndex < 0 ? "" : ref.slice(hashIndex + 1);
  let file = fromFile;
  let fragment: string;
  try {
    if (rawPath !== "") {
      file = posix.normalize(
        posix.join(posix.dirname(fromFile), decodeURIComponent(rawPath)),
      );
    }
    fragment = decodeURIComponent(rawFragment);
  } catch {
    return undefined;
  }

  const document = referenceDocument(
    file,
    specPath,
    specification,
    referenceDocuments,
  );
  if (document === undefined) {
    return undefined;
  }
  if (fragment === "") {
    return { value: document, file };
  }

  let target: unknown = document;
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
        target = current;
        break;
      }
      pending.push(
        ...(Array.isArray(current) ? current : Object.values(current)),
      );
    }
    return target === document ? undefined : { value: target, file };
  }

  for (const encodedPart of fragment.slice(1).split("/")) {
    if (/~(?![01])/.test(encodedPart)) {
      return undefined;
    }
    const part = encodedPart.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(target) && /^(0|[1-9]\d*)$/.test(part)) {
      target = target[Number(part)];
    } else if (isObject(target) && Object.hasOwn(target, part)) {
      target = target[part];
    } else {
      return undefined;
    }
    if (target === undefined) {
      return undefined;
    }
  }
  return { value: target, file };
}

function resolvePathItem(
  value: unknown,
  path: string,
  specPath: string,
  specification: JsonObject,
  referenceDocuments: OpenApiData["referenceDocuments"],
): { value: JsonObject; file: string } | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  let current = value;
  let file = specPath;
  const visited = new Set<string>();
  for (let depth = 0; depth < 16; depth += 1) {
    const ref = stringValue(current.$ref);
    if (ref === undefined) {
      return { value: current, file };
    }
    const key = `${file}:${ref}`;
    if (visited.has(key)) {
      throw new UserInputError(
        `Path Item reference cycle while resolving "${path}" through "${ref}".`,
      );
    }
    visited.add(key);
    const target = resolveReference(
      ref,
      file,
      specPath,
      specification,
      referenceDocuments,
    );
    if (target === undefined || !isObject(target.value)) {
      throw new UserInputError(
        `Cannot resolve Path Item reference "${ref}" for "${path}".`,
      );
    }
    const siblings = { ...current };
    delete siblings.$ref;
    current = { ...target.value, ...siblings };
    file = target.file;
  }
  throw new UserInputError(
    `Path Item reference chain for "${path}" exceeds the supported depth.`,
  );
}

function collectOperations(
  specification: JsonObject,
  specPath: string,
  referenceDocuments: OpenApiData["referenceDocuments"],
): {
  operations: ApiOperation[];
  warnings: string[];
  specification: JsonObject;
} {
  const methods = [
    "get",
    "put",
    "post",
    "delete",
    "options",
    "head",
    "patch",
    "trace",
  ];
  const declaredTags = Array.isArray(specification.tags)
    ? specification.tags
        .filter(isObject)
        .map((tag) => stringValue(tag.name))
        .filter((name): name is string => name !== undefined)
    : [];
  const tagOrder = new Map(declaredTags.map((tag, index) => [tag, index]));
  const rawPaths = isObject(specification.paths) ? specification.paths : {};
  const paths: Record<string, unknown> = {};
  const unsorted: Array<{ operation: ApiOperation; sourceOrder: number }> = [];
  const anchors = new Map<string, string>();
  const warnings: string[] = [];
  let sourceOrder = 0;

  for (const [path, rawPathItem] of Object.entries(rawPaths)) {
    const resolvedPathItem = resolvePathItem(
      rawPathItem,
      path,
      specPath,
      specification,
      referenceDocuments,
    );
    if (resolvedPathItem === undefined) {
      paths[path] = rawPathItem;
      continue;
    }
    const { value: pathItem, file: sourceFile } = resolvedPathItem;
    paths[path] = pathItem;
    for (const method of methods) {
      const rawOperation = pathItem[method];
      if (!isObject(rawOperation)) {
        continue;
      }

      const operationId = stringValue(rawOperation.operationId);
      const anchor = operationId ?? fallbackAnchor(method, path);
      const previousAnchor = anchors.get(anchor);
      if (previousAnchor !== undefined) {
        throw new UserInputError(
          `Operations ${previousAnchor} and ${method.toUpperCase()} ${path} produce the same anchor "${anchor}".`,
        );
      }
      anchors.set(anchor, `${method.toUpperCase()} ${path}`);
      if (operationId === undefined) {
        warnings.push(
          `Operation ${method.toUpperCase()} ${path} has no operationId; generated anchor "${anchor}".`,
        );
      }
      const tags = Array.isArray(rawOperation.tags)
        ? rawOperation.tags.filter(
            (tag): tag is string => typeof tag === "string",
          )
        : [];
      const summary = stringValue(rawOperation.summary);
      const description = stringValue(rawOperation.description);
      const operation: ApiOperation = {
        anchor,
        method: method.toUpperCase(),
        path,
        sourceFile,
        tags,
        deprecated: rawOperation.deprecated === true,
        ...(operationId === undefined ? {} : { operationId }),
        ...(summary === undefined ? {} : { summary }),
        ...(description === undefined ? {} : { description }),
      };
      unsorted.push({ operation, sourceOrder });
      sourceOrder += 1;
    }
  }

  unsorted.sort((left, right) => {
    const leftOrder = left.operation.tags.reduce(
      (minimum, tag) =>
        Math.min(minimum, tagOrder.get(tag) ?? Number.MAX_SAFE_INTEGER),
      Number.MAX_SAFE_INTEGER,
    );
    const rightOrder = right.operation.tags.reduce(
      (minimum, tag) =>
        Math.min(minimum, tagOrder.get(tag) ?? Number.MAX_SAFE_INTEGER),
      Number.MAX_SAFE_INTEGER,
    );
    return leftOrder - rightOrder || left.sourceOrder - right.sourceOrder;
  });

  return {
    operations: unsorted.map(({ operation }) => operation),
    warnings,
    specification: { ...specification, paths },
  };
}

function createModel(
  config: ProjectConfig,
  openApi: OpenApiData,
  guides: GuideDocument[],
): {
  model: DocumentationModel;
  warnings: string[];
} {
  const info = openApi.specification.info;
  if (!isObject(info)) {
    throw new UserInputError('OpenAPI field "info" must be an object.');
  }
  const title = stringValue(info.title);
  const version = stringValue(info.version);
  if (title === undefined || version === undefined) {
    throw new UserInputError(
      'OpenAPI fields "info.title" and "info.version" must be non-empty strings.',
    );
  }
  const rawTags = Array.isArray(openApi.specification.tags)
    ? openApi.specification.tags
    : [];
  const tags = rawTags.flatMap((tag) => {
    if (!isObject(tag)) {
      return [];
    }
    const name = stringValue(tag.name);
    if (name === undefined) {
      return [];
    }
    const description = stringValue(tag.description);
    return [
      {
        name,
        ...(description === undefined ? {} : { description }),
      },
    ];
  });
  const components = isObject(openApi.specification.components)
    ? openApi.specification.components
    : {};
  const rawSchemas = isObject(components.schemas) ? components.schemas : {};
  const specPath = toPosixPath(relative(config.configDir, config.specPath));
  const collected = collectOperations(
    openApi.specification,
    specPath,
    openApi.referenceDocuments,
  );
  const description = stringValue(info.description);
  const renderedGuides = renderGuides(guides);

  return {
    model: {
      schemaVersion: 1,
      basePath: config.basePath,
      specPath,
      uiLocale: config.uiLocale,
      api: {
        title,
        version,
        openapiVersion: openApi.openapiVersion,
        ...(description === undefined ? {} : { description }),
        tags,
      },
      operations: collected.operations,
      schemas: Object.keys(rawSchemas),
      guides: renderedGuides,
      specification: collected.specification,
      referenceDocuments: openApi.referenceDocuments,
    },
    warnings: collected.warnings,
  };
}

function renderIndex(model: DocumentationModel): string {
  const baseHref = model.basePath === "/" ? "/" : `${model.basePath}/`;
  return `<!doctype html>
<html lang="${model.uiLocale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' https: data:; base-uri 'self'; form-action 'none'">
  <base href="${escapeHtml(baseHref)}">
  <!-- REFERENCE_FAVICON -->
  <title>${escapeHtml(model.api.title)} — API documentation</title>
  <link rel="stylesheet" href="styles.css">
  <script type="module" src="app.js"></script>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <header class="site-header">
    <button class="menu-toggle" id="menu-toggle" type="button" aria-expanded="false" aria-controls="sidebar">Menu</button>
    <a class="brand" href="#" aria-label="${escapeHtml(model.api.title)} overview"><!-- REFERENCE_BRAND_LOGO -->${escapeHtml(model.api.title)}</a>
    <div class="header-meta"><span>API ${escapeHtml(model.api.version)}</span><span>OpenAPI ${escapeHtml(model.api.openapiVersion)}</span></div>
    <form class="search-form" role="search">
      <label class="search-label" for="doc-search">Search docs</label>
      <input id="doc-search" class="search-input" type="search" autocomplete="off" placeholder="Search guides, operations, schemas">
    </form>
  </header>
  <div class="site-layout">
    <aside class="sidebar" id="sidebar">
      <nav id="navigation" aria-label="Documentation navigation"></nav>
    </aside>
    <button class="nav-backdrop" id="nav-backdrop" type="button" aria-label="Close navigation" hidden></button>
    <main class="main-content" id="main-content" tabindex="-1">
      <p class="loading-message" role="status">Loading documentation…</p>
    </main>
  </div>
  <!-- REFERENCE_WIDGET_SCRIPT -->
</body>
</html>
`;
}

async function assertGeneratedFileIsSafe(filePath: string): Promise<void> {
  try {
    const fileStat = await lstat(filePath);
    if (fileStat.isSymbolicLink()) {
      throw new UserInputError(
        `Refusing to overwrite symbolic link "${filePath}".`,
      );
    }
    if (!fileStat.isFile()) {
      throw new UserInputError(
        `Generated output path "${filePath}" is not a regular file.`,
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
      error.code === "ENOENT"
    ) {
      return;
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new UserInputError(
      `Cannot inspect output file "${filePath}": ${reason}`,
    );
  }
}

async function writeGeneratedFile(
  filePath: string,
  contents: string,
): Promise<void> {
  const temporaryPath = join(
    dirname(filePath),
    `.openapi-doc-${randomUUID()}.tmp`,
  );
  try {
    await writeFile(temporaryPath, contents, {
      encoding: "utf8",
      flag: "wx",
    });
    await rename(temporaryPath, filePath);
  } catch (error) {
    try {
      await rm(temporaryPath, { force: true });
    } catch (cleanupError) {
      const reason =
        cleanupError instanceof Error
          ? cleanupError.message
          : String(cleanupError);
      throw new UserInputError(
        `Cannot clean temporary output "${temporaryPath}": ${reason}`,
      );
    }
    throw error;
  }
}

export async function validateProject(
  configArgument: string,
): Promise<ValidatedProject> {
  const config = await loadProjectConfig(configArgument);
  const openApi = await loadOpenApi(config);
  const guides = await loadGuides(config);
  const { model, warnings } = createModel(config, openApi, guides);
  return { config, model, warnings };
}

export async function buildProject(
  configArgument: string,
  outputOverride?: string,
): Promise<
  ValidatedProject & {
    outputDirectory: string;
    outputFile: string;
    markdownFile?: string;
  }
> {
  const validated = await validateProject(configArgument);
  const outputDirectory = await resolveOutputDirectory(
    validated.config,
    outputOverride,
  );
  const outputFile = join(outputDirectory, "openapi-doc-data.json");
  const indexFile = join(outputDirectory, "index.html");
  const appFile = join(outputDirectory, "app.js");
  const schemaExampleFile = join(outputDirectory, "schema-example.js");
  const stylesFile = join(outputDirectory, "styles.css");
  const markdownFile = validated.config.markdownOutput;
  let serialized: string;
  let markdown: string | undefined;
  try {
    serialized = `${JSON.stringify(validated.model, null, 2)}\n`;
    if (markdownFile !== undefined) {
      markdown = renderOpenApiMarkdown(validated.model);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new UserInputError(`Cannot serialize documentation model: ${reason}`);
  }

  try {
    const [appScript, schemaExampleScript, styles] = await Promise.all([
      readFile(new URL("./client.js", import.meta.url), "utf8"),
      readFile(new URL("./schema-example.js", import.meta.url), "utf8"),
      readFile(new URL("./styles.css", import.meta.url), "utf8"),
    ]);
    await mkdir(outputDirectory, { recursive: true });
    if (markdownFile !== undefined) {
      await mkdir(dirname(markdownFile), { recursive: true });
    }
    const generatedFiles = [
      outputFile,
      indexFile,
      appFile,
      schemaExampleFile,
      stylesFile,
      ...(markdownFile === undefined ? [] : [markdownFile]),
    ];
    for (const filePath of generatedFiles) {
      await assertGeneratedFileIsSafe(filePath);
    }
    await writeGeneratedFile(outputFile, serialized);
    await writeGeneratedFile(indexFile, renderIndex(validated.model));
    await writeGeneratedFile(appFile, appScript);
    await writeGeneratedFile(schemaExampleFile, schemaExampleScript);
    await writeGeneratedFile(stylesFile, styles);
    if (markdownFile !== undefined && markdown !== undefined) {
      await writeGeneratedFile(markdownFile, markdown);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new UserInputError(
      `Cannot write static documentation output in "${outputDirectory}": ${reason}`,
    );
  }

  return {
    ...validated,
    outputDirectory,
    outputFile,
    ...(markdownFile === undefined ? {} : { markdownFile }),
  };
}
