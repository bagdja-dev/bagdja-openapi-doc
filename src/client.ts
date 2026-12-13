import { buildSchemaExample } from "./schema-example.js";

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

interface GuidePage {
  title: string;
  slug: string;
  file: string;
  content: string;
  html: string;
}

interface DocumentationModel {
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
  guides: GuidePage[];
  specification: JsonObject;
  referenceDocuments: Array<{ path: string; document: unknown }>;
}

interface ResolvedReference {
  value: unknown;
  file: string;
  pointer: string;
}

interface SearchEntry {
  label: string;
  detail: string;
  href: string;
  haystack: string;
}

const translations = {
  id: {
    skip: "Lewati ke konten",
    menu: "Menu",
    closeMenu: "Tutup menu",
    searchLabel: "Cari dokumentasi",
    searchPlaceholder: "Cari panduan, endpoint, schema",
    guides: "Panduan",
    api: "Referensi API",
    schemas: "Schema",
    overview: "Ringkasan",
    operations: "Endpoint",
    guideCount: "panduan",
    operationCount: "endpoint",
    schemaCount: "schema",
    noGuides: "Belum ada panduan yang dikonfigurasi.",
    noOperations: "Tidak ada operasi API pada spesifikasi ini.",
    noSchemas: "Tidak ada schema yang didefinisikan.",
    noResults: "Tidak ada hasil yang cocok.",
    searchResults: "Hasil pencarian",
    overviewDescription: "Panduan integrasi dan referensi endpoint.",
    gettingStarted: "Mulai di sini",
    guidesAndReference: "Panduan dan referensi",
    request: "Request",
    response: "Response",
    parameters: "Parameter",
    requestBody: "Request body",
    responses: "Responses",
    authentication: "Autentikasi",
    noParameters: "Endpoint ini tidak mendeklarasikan parameter.",
    noRequestBody: "Endpoint ini tidak mendeklarasikan request body.",
    noResponses: "Endpoint ini tidak mendeklarasikan response.",
    noAuthentication: "Tidak ada skema autentikasi yang dideklarasikan.",
    noExample: "Spesifikasi tidak menyediakan contoh untuk media type ini.",
    derivedExample: "Contoh turunan dari schema",
    deprecated: "Deprecated",
    required: "Wajib",
    optional: "Opsional",
    copyPath: "Salin path",
    copyExample: "Salin contoh",
    copied: "Tersalin",
    copyFailed: "Gagal menyalin",
    properties: "Properties",
    additionalProperties: "Properties tambahan",
    allowed: "Diizinkan",
    notAllowed: "Tidak diizinkan",
    anyValue: "Nilai apa pun",
    noValues: "Tidak ada nilai yang diizinkan",
    enum: "Nilai yang tersedia",
    schemasHeading: "Schema tersedia",
    apiReference: "Referensi API",
    guide: "Panduan",
    operation: "Endpoint",
    securityNone: "Tidak ada autentikasi yang diwajibkan.",
    securityLogicMultiple:
      "Pilih salah satu kelompok autentikasi; semua skema dalam satu kelompok wajib digunakan bersama.",
    securityLogicSingle:
      "Semua skema autentikasi dalam kelompok ini wajib digunakan bersama.",
    unknownReference: "Referensi tidak dapat ditampilkan.",
    loading: "Memuat dokumentasi…",
    loadFailed: "Dokumentasi gagal dimuat.",
    notFound: "Halaman tidak ditemukan.",
    notFoundDetail: "Tautan mungkin sudah berubah atau tidak tersedia.",
    themeLabel: "Dokumentasi API",
    openApiLabel: "OpenAPI",
    schemasEmpty: "Belum ada schema.",
    searchCount: (count: number) => `${count} hasil`,
    unavailable: "Tidak tersedia",
    description: "Deskripsi",
    mediaType: "Media type",
    example: "Contoh",
    path: "Path",
    statusCode: "Status",
    copyStatus: "Status salin",
    browseGuides: "Jelajahi panduan",
    browseApi: "Jelajahi endpoint",
    trySearch: "Cari panduan, endpoint, atau schema.",
  },
  en: {
    skip: "Skip to content",
    menu: "Menu",
    closeMenu: "Close menu",
    searchLabel: "Search documentation",
    searchPlaceholder: "Search guides, operations, schemas",
    guides: "Guides",
    api: "API reference",
    schemas: "Schemas",
    overview: "Overview",
    operations: "Operations",
    guideCount: "guides",
    operationCount: "operations",
    schemaCount: "schemas",
    noGuides: "No guides are configured.",
    noOperations: "No API operations are defined.",
    noSchemas: "No schemas are defined.",
    noResults: "No matching results.",
    searchResults: "Search results",
    overviewDescription: "Integration guides and endpoint reference.",
    gettingStarted: "Start here",
    guidesAndReference: "Guides and reference",
    request: "Request",
    response: "Response",
    parameters: "Parameters",
    requestBody: "Request body",
    responses: "Responses",
    authentication: "Authentication",
    noParameters: "This operation does not declare parameters.",
    noRequestBody: "This operation does not declare a request body.",
    noResponses: "This operation does not declare responses.",
    noAuthentication: "No authentication schemes are declared.",
    noExample:
      "The specification does not provide an example for this media type.",
    derivedExample: "Schema-derived example",
    deprecated: "Deprecated",
    required: "Required",
    optional: "Optional",
    copyPath: "Copy path",
    copyExample: "Copy example",
    copied: "Copied",
    copyFailed: "Copy failed",
    properties: "Properties",
    additionalProperties: "Additional properties",
    allowed: "Allowed",
    notAllowed: "Not allowed",
    anyValue: "Any value",
    noValues: "No value is allowed",
    enum: "Allowed values",
    schemasHeading: "Available schemas",
    apiReference: "API reference",
    guide: "Guide",
    operation: "Operation",
    securityNone: "No authentication is required.",
    securityLogicMultiple:
      "Satisfy any one authentication group; all schemes within a group are required together.",
    securityLogicSingle:
      "All authentication schemes in this group are required together.",
    unknownReference: "This reference cannot be displayed.",
    loading: "Loading documentation…",
    loadFailed: "Documentation could not be loaded.",
    notFound: "Page not found.",
    notFoundDetail: "The link may have changed or is no longer available.",
    themeLabel: "API documentation",
    openApiLabel: "OpenAPI",
    schemasEmpty: "No schemas are defined.",
    searchCount: (count: number) =>
      `${count} ${count === 1 ? "result" : "results"}`,
    unavailable: "Not available",
    description: "Description",
    mediaType: "Media type",
    example: "Example",
    path: "Path",
    statusCode: "Status",
    copyStatus: "Copy status",
    browseGuides: "Browse guides",
    browseApi: "Browse operations",
    trySearch: "Search guides, operations, or schemas.",
  },
} as const;

const main = document.querySelector<HTMLElement>("#main-content");
const navigation = document.querySelector<HTMLElement>("#navigation");
const searchInput = document.querySelector<HTMLInputElement>("#doc-search");
const searchForm = document.querySelector<HTMLFormElement>(".search-form");
const sidebar = document.querySelector<HTMLElement>("#sidebar");
const navBackdrop = document.querySelector<HTMLButtonElement>("#nav-backdrop");
const menuToggle = document.querySelector<HTMLButtonElement>("#menu-toggle");
const skipLink = document.querySelector<HTMLAnchorElement>(".skip-link");
type Locale = {
  [Key in keyof typeof translations.en]: (typeof translations.en)[Key] extends (
    ...args: infer Arguments
  ) => infer Result
    ? (...args: Arguments) => Result
    : string;
};
let model: DocumentationModel | undefined;
let locale: Locale = translations.en;
let searchEntries: SearchEntry[] = [];

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function hasOwn(value: JsonObject, key: string): boolean {
  return Object.hasOwn(value, key);
}

function isGuidePage(value: unknown): value is GuidePage {
  return (
    isObject(value) &&
    typeof value.title === "string" &&
    typeof value.slug === "string" &&
    typeof value.file === "string" &&
    typeof value.content === "string" &&
    typeof value.html === "string"
  );
}

function isApiOperation(value: unknown): value is ApiOperation {
  return (
    isObject(value) &&
    typeof value.anchor === "string" &&
    typeof value.method === "string" &&
    typeof value.path === "string" &&
    typeof value.sourceFile === "string" &&
    Array.isArray(value.tags) &&
    value.tags.every((tag) => typeof tag === "string") &&
    typeof value.deprecated === "boolean" &&
    (value.operationId === undefined ||
      typeof value.operationId === "string") &&
    (value.summary === undefined || typeof value.summary === "string") &&
    (value.description === undefined || typeof value.description === "string")
  );
}

function isApiTag(
  value: unknown,
): value is { name: string; description?: string } {
  return (
    isObject(value) &&
    typeof value.name === "string" &&
    (value.description === undefined || typeof value.description === "string")
  );
}

function element(tagName: string, className = "", text?: string): HTMLElement {
  const result = document.createElement(tagName);
  if (className !== "") {
    result.className = className;
  }
  if (text !== undefined) {
    result.textContent = text;
  }
  return result;
}

function routeHref(kind: string, key: string): string {
  return `#/${kind}/${encodeURIComponent(key)}`;
}

function createLink(
  label: string,
  href: string,
  className = "",
): HTMLAnchorElement {
  const result = document.createElement("a");
  result.textContent = label;
  result.href = href;
  if (className !== "") {
    result.className = className;
  }
  return result;
}

function sectionHeading(title: string, level = 2): HTMLElement {
  return element(`h${level}`, "", title);
}

function addParagraph(container: HTMLElement, value: unknown): void {
  if (typeof value !== "string" || value.trim() === "") {
    return;
  }
  const paragraph = element("p", "prose-text", value);
  container.append(paragraph);
}

function isDocumentationModel(value: unknown): value is DocumentationModel {
  if (!isObject(value) || !isObject(value.api)) {
    return false;
  }
  return (
    typeof value.api.title === "string" &&
    typeof value.api.version === "string" &&
    typeof value.api.openapiVersion === "string" &&
    (value.api.description === undefined ||
      typeof value.api.description === "string") &&
    Array.isArray(value.api.tags) &&
    value.api.tags.every(isApiTag) &&
    isObject(value.specification) &&
    Array.isArray(value.operations) &&
    value.operations.every(isApiOperation) &&
    Array.isArray(value.guides) &&
    value.guides.every(isGuidePage) &&
    Array.isArray(value.schemas) &&
    value.schemas.every((schema) => typeof schema === "string") &&
    Array.isArray(value.referenceDocuments) &&
    value.referenceDocuments.every(
      (reference) =>
        isObject(reference) &&
        typeof reference.path === "string" &&
        Object.hasOwn(reference, "document"),
    ) &&
    typeof value.specPath === "string" &&
    typeof value.basePath === "string" &&
    (value.uiLocale === "id" || value.uiLocale === "en")
  );
}

function getModel(value: unknown): DocumentationModel | undefined {
  return isDocumentationModel(value) ? value : undefined;
}

function specification(): JsonObject {
  return model?.specification ?? {};
}

function getDocument(file: string): unknown {
  if (model === undefined || file === model.specPath) {
    return specification();
  }
  return model.referenceDocuments.find((entry) => entry.path === file)
    ?.document;
}

function findAnchor(value: unknown, anchor: string): unknown {
  const pending: unknown[] = [value];
  const visited = new WeakSet<object>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (!isObject(current) && !Array.isArray(current)) {
      continue;
    }
    if (visited.has(current)) {
      continue;
    }
    visited.add(current);
    if (isObject(current)) {
      if (current.$anchor === anchor || current.$dynamicAnchor === anchor) {
        return current;
      }
      pending.push(...Object.values(current));
    } else {
      pending.push(...current);
    }
  }
  return undefined;
}

function resolveReference(
  ref: string,
  fromFile = model?.specPath ?? "",
): ResolvedReference | undefined {
  if (model === undefined || ref.startsWith("//")) {
    return undefined;
  }
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(ref)?.[1];
  if (scheme !== undefined) {
    return undefined;
  }
  const hashIndex = ref.indexOf("#");
  const rawPath = hashIndex < 0 ? ref : ref.slice(0, hashIndex);
  const rawFragment = hashIndex < 0 ? "" : ref.slice(hashIndex + 1);
  let file = fromFile;
  let fragment: string;
  try {
    if (rawPath !== "") {
      const pathSegments = rawPath.startsWith("/")
        ? []
        : fromFile.split("/").slice(0, -1);
      for (const segment of decodeURIComponent(rawPath).split("/")) {
        if (segment === "" || segment === ".") {
          continue;
        }
        if (segment === "..") {
          if (pathSegments.length === 0) {
            return undefined;
          }
          pathSegments.pop();
        } else {
          pathSegments.push(segment);
        }
      }
      file = pathSegments.join("/");
    }
    fragment = decodeURIComponent(rawFragment);
  } catch {
    return undefined;
  }
  if (file === ".." || file.startsWith("../")) {
    return undefined;
  }
  const source = getDocument(file);
  if (source === undefined) {
    return undefined;
  }
  if (fragment === "") {
    return { value: source, file, pointer: "" };
  }
  if (!fragment.startsWith("/")) {
    const value = findAnchor(source, fragment);
    return value === undefined
      ? undefined
      : { value, file, pointer: `@${fragment}` };
  }

  let current: unknown = source;
  for (const encodedPart of fragment.slice(1).split("/")) {
    if (/~(?![01])/.test(encodedPart)) {
      return undefined;
    }
    const part = encodedPart.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(current) && /^(0|[1-9]\d*)$/.test(part)) {
      current = current[Number(part)];
    } else if (isObject(current) && hasOwn(current, part)) {
      current = current[part];
    } else {
      return undefined;
    }
    if (current === undefined) {
      return undefined;
    }
  }
  return { value: current, file, pointer: fragment };
}

function resolveObject(
  value: unknown,
  fromFile = model?.specPath ?? "",
): { value: JsonObject; file: string } | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  let current = value;
  let file = fromFile;
  const visited = new Set<string>();
  for (let depth = 0; depth < 16; depth += 1) {
    const ref = asString(current.$ref);
    if (ref === undefined) {
      return { value: current, file };
    }
    if (visited.has(`${file}:${ref}`)) {
      return { value: current, file };
    }
    visited.add(`${file}:${ref}`);
    const resolved = resolveReference(ref, file);
    if (!resolved || !isObject(resolved.value)) {
      return { value: current, file };
    }
    const siblings = { ...current };
    delete siblings.$ref;
    current = { ...resolved.value, ...siblings };
    file = resolved.file;
  }
  return { value: current, file };
}

function jsonLabel(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function codeBlock(value: unknown, label: string): HTMLElement {
  const section = element("section", "example-block");
  const header = element("div", "example-header");
  header.append(element("h4", "", label));
  const pre = element("pre");
  const code = element("code");
  code.textContent = jsonLabel(value);
  pre.append(code);
  section.append(header, pre);
  addCopyButton(header, jsonLabel(value), locale.copyExample);
  return section;
}

function addCopyButton(
  container: HTMLElement,
  value: string,
  label: string,
): void {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-button";
  button.textContent = label;
  const status = element("span", "copy-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-label", locale.copyStatus);
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(value);
      status.textContent = locale.copied;
    } catch (error) {
      status.textContent = locale.copyFailed;
      console.error("Could not copy documentation value.", error);
    }
  });
  container.append(button, status);
}

function renderSchema(
  schema: unknown,
  fromFile: string,
  depth = 0,
  showExamples = true,
): HTMLElement {
  const wrapper = element("div", "schema-node");
  if (typeof schema === "boolean") {
    wrapper.append(
      element("code", "type-label", schema ? locale.anyValue : locale.noValues),
    );
    return wrapper;
  }
  if (!isObject(schema)) {
    wrapper.append(
      element("code", "type-label", asString(schema) ?? locale.unavailable),
    );
    return wrapper;
  }

  const ref = asString(schema.$ref);
  if (ref !== undefined) {
    const target = resolveReference(ref, fromFile);
    const schemaPrefix = "/components/schemas/";
    const schemaName =
      target !== undefined &&
      target.file === model?.specPath &&
      target.pointer.startsWith(schemaPrefix)
        ? target.pointer
            .slice(schemaPrefix.length)
            .split("/")[0]
            ?.replace(/~1/g, "/")
            .replace(/~0/g, "~")
        : undefined;
    const label = schemaName
      ? `${schemaName} (${ref})`
      : `${locale.unknownReference} ${ref}`;
    if (schemaName !== undefined) {
      wrapper.append(createLink(label, routeHref("schema", schemaName)));
    } else if (target !== undefined && depth < 4) {
      wrapper.append(element("code", "reference-label", label));
      wrapper.append(
        renderSchema(target.value, target.file, depth + 1, showExamples),
      );
    } else {
      wrapper.append(element("code", "reference-label", label));
    }
    return wrapper;
  }

  const typeValue =
    asString(schema.type) ??
    (Array.isArray(schema.type)
      ? schema.type
          .filter((type): type is string => typeof type === "string")
          .join(" | ")
      : undefined);
  const typeName =
    typeValue ??
    (isObject(schema.properties)
      ? "object"
      : isObject(schema.items)
        ? "array"
        : locale.unavailable);
  const metadata = element("div", "schema-meta");
  metadata.append(element("code", "type-label", typeName));
  const format = asString(schema.format);
  if (format !== undefined) {
    metadata.append(element("span", "format-label", format));
  }
  if (schema.nullable === true) {
    metadata.append(element("span", "format-label", "nullable"));
  }
  wrapper.append(metadata);
  addParagraph(wrapper, schema.description);

  if (Array.isArray(schema.enum)) {
    const enumBlock = element("div", "schema-enum");
    enumBlock.append(element("strong", "", `${locale.enum}: `));
    enumBlock.append(
      element("code", "", schema.enum.map(jsonLabel).join(", ")),
    );
    wrapper.append(enumBlock);
  }

  if (showExamples) {
    const example = hasOwn(schema, "example")
      ? schema.example
      : Array.isArray(schema.examples)
        ? schema.examples[0]
        : undefined;
    if (example !== undefined) {
      wrapper.append(codeBlock(example, locale.example));
    }
  }

  const properties = isObject(schema.properties)
    ? Object.entries(schema.properties)
    : [];
  if (properties.length > 0 && depth < 4) {
    const required = new Set(
      Array.isArray(schema.required)
        ? schema.required.filter(
            (item): item is string => typeof item === "string",
          )
        : [],
    );
    const list = element("dl", "property-list");
    for (const [name, propertySchema] of properties) {
      const term = element("dt", "property-name");
      term.append(element("code", "", name));
      term.append(
        element(
          "span",
          required.has(name) ? "required-label" : "optional-label",
          required.has(name) ? locale.required : locale.optional,
        ),
      );
      const definition = element("dd", "property-definition");
      definition.append(
        renderSchema(propertySchema, fromFile, depth + 1, showExamples),
      );
      list.append(term, definition);
    }
    wrapper.append(sectionHeading(locale.properties, 4), list);
  }

  if (
    (isObject(schema.items) || typeof schema.items === "boolean") &&
    depth < 4
  ) {
    const items = element("div", "schema-items");
    items.append(element("strong", "", "Items"));
    items.append(renderSchema(schema.items, fromFile, depth + 1, showExamples));
    wrapper.append(items);
  }

  if (isObject(schema.additionalProperties) && depth < 4) {
    const additional = element("div", "schema-items");
    additional.append(
      element("strong", "", locale.additionalProperties),
      renderSchema(
        schema.additionalProperties,
        fromFile,
        depth + 1,
        showExamples,
      ),
    );
    wrapper.append(additional);
  } else if (typeof schema.additionalProperties === "boolean") {
    wrapper.append(
      element(
        "p",
        "muted",
        `${locale.additionalProperties}: ${schema.additionalProperties ? locale.allowed : locale.notAllowed}`,
      ),
    );
  }

  for (const composition of ["allOf", "oneOf", "anyOf"] as const) {
    const variants = schema[composition];
    if (!Array.isArray(variants) || variants.length === 0 || depth >= 4) {
      continue;
    }
    const group = element("div", "schema-composition");
    group.append(sectionHeading(composition, 4));
    for (const variant of variants) {
      group.append(renderSchema(variant, fromFile, depth + 1, showExamples));
    }
    wrapper.append(group);
  }

  if (depth >= 4 && properties.length > 0) {
    wrapper.append(
      element(
        "p",
        "muted",
        `${properties.length} ${locale.properties.toLowerCase()}`,
      ),
    );
  }
  return wrapper;
}

function renderSchemaPage(name: string): HTMLElement {
  const page = element("article", "doc-page");
  const components = specification().components;
  const schemaSet = isObject(components) ? components : {};
  const schemas = isObject(schemaSet.schemas) ? schemaSet.schemas : {};
  const schema = schemas[name];
  if (schema === undefined) {
    return renderNotFound();
  }
  page.append(
    element("p", "eyebrow", locale.schemasHeading),
    sectionHeading(name, 1),
    renderSchema(schema, model?.specPath ?? ""),
  );
  return page;
}

function renderOverview(): HTMLElement {
  if (model === undefined) {
    return element("p", "loading-message", locale.loading);
  }
  const page = element("article", "doc-page overview-page");
  const intro = element("section", "overview-intro");
  intro.append(
    element("p", "eyebrow", locale.themeLabel),
    sectionHeading(model.api.title, 1),
  );
  const description =
    model.api.description?.trim() || locale.overviewDescription;
  addParagraph(intro, description);
  const metrics = element("div", "metric-row");
  for (const [label, count] of [
    [locale.guideCount, model.guides.length],
    [locale.operationCount, model.operations.length],
    [locale.schemaCount, model.schemas.length],
  ] as const) {
    const metric = element("div", "metric");
    metric.append(
      element("strong", "", String(count)),
      element("span", "", label),
    );
    metrics.append(metric);
  }
  intro.append(metrics);
  page.append(intro);

  const guideSection = element("section", "overview-section");
  guideSection.append(sectionHeading(locale.gettingStarted));
  const guideGrid = element("div", "link-grid");
  if (model.guides.length === 0) {
    guideGrid.append(element("p", "muted", locale.noGuides));
  } else {
    for (const guide of model.guides) {
      const card = createLink(
        "",
        routeHref("guide", guide.slug),
        "overview-link",
      );
      card.append(
        element("strong", "", guide.title),
        element("span", "", guide.file),
      );
      guideGrid.append(card);
    }
  }
  guideSection.append(guideGrid);
  page.append(guideSection);

  const apiSection = element("section", "overview-section");
  apiSection.append(sectionHeading(locale.guidesAndReference));
  const apiGrid = element("div", "link-grid");
  if (model.operations.length === 0) {
    apiGrid.append(element("p", "muted", locale.noOperations));
  } else {
    for (const operation of model.operations.slice(0, 6)) {
      const card = createLink(
        "",
        routeHref("operation", operation.anchor),
        "overview-link operation-link",
      );
      card.append(
        element(
          "span",
          `method-badge method--${operation.method.toLowerCase()}`,
          operation.method,
        ),
        element("code", "path-code", operation.path),
        element("span", "link-summary", operation.summary ?? operation.path),
      );
      apiGrid.append(card);
    }
  }
  apiSection.append(apiGrid);
  page.append(apiSection);

  if (model.schemas.length > 0) {
    const schemaSection = element("section", "overview-section");
    schemaSection.append(sectionHeading(locale.schemasHeading));
    schemaSection.append(
      createLink(
        `${model.schemas.length} ${locale.schemaCount}`,
        routeHref("schemas", "all"),
        "text-link",
      ),
    );
    page.append(schemaSection);
  }
  return page;
}

function renderGuide(slug: string): HTMLElement {
  const guide = model?.guides.find((item) => item.slug === slug);
  if (guide === undefined) {
    return renderNotFound();
  }
  const page = element("article", "doc-page guide-page");
  page.append(
    element("p", "eyebrow", locale.guide),
    sectionHeading(guide.title, 1),
  );
  const content = element("div", "markdown-content");
  content.innerHTML = guide.html;
  page.append(content);
  return page;
}

function renderNotFound(): HTMLElement {
  const page = element("article", "doc-page not-found");
  page.append(
    sectionHeading(locale.notFound, 1),
    element("p", "muted", locale.notFoundDetail),
    createLink(locale.overview, "#", "text-link"),
  );
  return page;
}

function renderExamples(
  container: HTMLElement,
  media: JsonObject,
  schema: unknown,
  fromFile: string,
): void {
  if (hasOwn(media, "example")) {
    container.append(codeBlock(media.example, locale.example));
    return;
  }
  let examples = false;
  if (isObject(media.examples)) {
    for (const [name, rawExample] of Object.entries(media.examples)) {
      const resolved = resolveObject(rawExample, fromFile);
      const example = resolved?.value;
      if (example !== undefined && hasOwn(example, "value")) {
        container.append(
          codeBlock(example.value, asString(example.summary) ?? name),
        );
        examples = true;
      }
    }
  }
  if (examples) {
    return;
  }
  if (isObject(schema)) {
    if (hasOwn(schema, "example")) {
      container.append(codeBlock(schema.example, locale.example));
      return;
    }
    if (Array.isArray(schema.examples) && schema.examples.length > 0) {
      for (const [index, example] of schema.examples.entries()) {
        container.append(codeBlock(example, `${locale.example} ${index + 1}`));
      }
      return;
    }
    const derivedExample = buildSchemaExample(
      schema,
      fromFile,
      (reference, sourceFile) => {
        const resolved = resolveReference(reference, sourceFile);
        return resolved === undefined
          ? undefined
          : { value: resolved.value, file: resolved.file };
      },
    );
    if (derivedExample !== undefined) {
      container.append(codeBlock(derivedExample, locale.derivedExample));
      return;
    }
  }
  container.append(element("p", "muted", locale.noExample));
}

function renderMedia(
  content: unknown,
  title: string,
  fromFile: string,
): HTMLElement {
  const block = element("div", "media-list");
  if (!isObject(content) || Object.keys(content).length === 0) {
    return block;
  }
  for (const [mediaType, rawMedia] of Object.entries(content)) {
    const resolved = resolveObject(rawMedia, fromFile);
    if (resolved === undefined) {
      continue;
    }
    const media = resolved.value;
    const item = element("section", "media-item");
    item.append(
      element("h4", "", `${title} · ${mediaType}`),
      renderSchema(media.schema, resolved.file, 0, false),
    );
    renderExamples(item, media, media.schema, resolved.file);
    block.append(item);
  }
  return block;
}

function renderParameters(
  pathItem: JsonObject,
  operation: JsonObject,
  fromFile: string,
): HTMLElement {
  const section = element("section", "detail-section");
  section.append(sectionHeading(locale.parameters));
  const pathParameters = Array.isArray(pathItem.parameters)
    ? pathItem.parameters
    : [];
  const operationParameters = Array.isArray(operation.parameters)
    ? operation.parameters
    : [];
  const parameters = new Map<string, { value: JsonObject; file: string }>();
  for (const rawParameter of [...pathParameters, ...operationParameters]) {
    const resolved = resolveObject(rawParameter, fromFile);
    if (resolved === undefined) {
      continue;
    }
    const key = `${String(resolved.value.in)}:${String(resolved.value.name)}`;
    parameters.set(key, resolved);
  }
  if (parameters.size === 0) {
    section.append(element("p", "muted", locale.noParameters));
    return section;
  }
  const list = element("dl", "parameter-list");
  for (const { value: parameter, file } of parameters.values()) {
    const term = element("dt", "parameter-name");
    term.append(
      element("code", "", asString(parameter.name) ?? locale.unavailable),
    );
    term.append(
      element("span", "location-label", asString(parameter.in) ?? ""),
    );
    term.append(
      element(
        "span",
        parameter.required === true ? "required-label" : "optional-label",
        parameter.required === true ? locale.required : locale.optional,
      ),
    );
    const definition = element("dd", "parameter-definition");
    addParagraph(definition, parameter.description);
    if (isObject(parameter.content)) {
      definition.append(renderMedia(parameter.content, locale.request, file));
    } else {
      definition.append(renderSchema(parameter.schema, file, 0, false));
      renderExamples(definition, parameter, parameter.schema, file);
    }
    list.append(term, definition);
  }
  section.append(list);
  return section;
}

function renderRequestBody(
  operation: JsonObject,
  fromFile: string,
): HTMLElement {
  const section = element("section", "detail-section");
  const title = element("div", "response-heading");
  title.append(sectionHeading(locale.requestBody));
  section.append(title);
  if (!hasOwn(operation, "requestBody")) {
    section.append(element("p", "muted", locale.noRequestBody));
    return section;
  }
  const resolved = resolveObject(operation.requestBody, fromFile);
  if (resolved === undefined) {
    section.append(element("p", "muted", locale.unknownReference));
    return section;
  }
  if (resolved.value.required === true) {
    title.append(element("span", "required-label", locale.required));
  }
  addParagraph(section, resolved.value.description);
  section.append(
    renderMedia(resolved.value.content, locale.request, resolved.file),
  );
  return section;
}

function renderResponses(operation: JsonObject, fromFile: string): HTMLElement {
  const section = element("section", "detail-section");
  section.append(sectionHeading(locale.responses));
  if (
    !isObject(operation.responses) ||
    Object.keys(operation.responses).length === 0
  ) {
    section.append(element("p", "muted", locale.noResponses));
    return section;
  }
  for (const [status, rawResponse] of Object.entries(operation.responses)) {
    const resolved = resolveObject(rawResponse, fromFile);
    if (resolved === undefined) {
      continue;
    }
    const response = element("section", "response-item");
    const header = element("div", "response-heading");
    header.append(
      element("span", "status-code", status),
      element(
        "h3",
        "",
        asString(resolved.value.description) ?? locale.response,
      ),
    );
    response.append(header);
    const headers = isObject(resolved.value.headers)
      ? Object.entries(resolved.value.headers)
      : [];
    if (headers.length > 0) {
      const headerList = element("ul", "response-headers");
      for (const [name, rawHeader] of headers) {
        const header = resolveObject(rawHeader, resolved.file);
        if (header !== undefined) {
          const item = element("li");
          item.append(element("code", "", name));
          if (header.value.required === true) {
            item.append(element("span", "required-label", locale.required));
          }
          addParagraph(item, header.value.description);
          item.append(renderSchema(header.value.schema, header.file));
          headerList.append(item);
        }
      }
      response.append(headerList);
    }
    response.append(
      renderMedia(resolved.value.content, locale.response, resolved.file),
    );
    section.append(response);
  }
  return section;
}

function renderSecurity(operation: JsonObject): HTMLElement {
  const section = element("section", "detail-section");
  section.append(sectionHeading(locale.authentication));
  const globalSecurity = specification().security;
  const requirements: unknown[] = Array.isArray(operation.security)
    ? operation.security
    : Array.isArray(globalSecurity)
      ? globalSecurity
      : [];
  if (requirements.length === 0) {
    section.append(element("p", "muted", locale.securityNone));
    return section;
  }
  const components = specification().components;
  const schemesContainer = isObject(components) ? components : {};
  const schemes = isObject(schemesContainer.securitySchemes)
    ? schemesContainer.securitySchemes
    : {};
  const list = element("ul", "security-list");
  for (const requirement of requirements) {
    if (!isObject(requirement)) {
      continue;
    }
    const names: string[] = [];
    for (const [name, scopes] of Object.entries(requirement)) {
      const resolved = resolveObject(schemes[name]);
      const scheme = resolved?.value;
      const detail = scheme
        ? [
            asString(scheme.type),
            asString(scheme.scheme),
            asString(scheme.in),
            asString(scheme.name),
            asString(scheme.description),
          ]
            .filter((part): part is string => part !== undefined)
            .join(" · ")
        : "";
      const scopeText = Array.isArray(scopes)
        ? scopes
            .filter((scope): scope is string => typeof scope === "string")
            .join(", ")
        : "";
      names.push(
        `${name}${detail ? ` — ${detail}` : ""}${scopeText ? ` · ${scopeText}` : ""}`,
      );
    }
    if (names.length > 0) {
      list.append(element("li", "", names.join(" + ")));
    }
  }
  if (list.childElementCount === 0) {
    section.append(element("p", "muted", locale.noAuthentication));
  } else {
    section.append(
      element(
        "p",
        "muted",
        requirements.length > 1
          ? locale.securityLogicMultiple
          : locale.securityLogicSingle,
      ),
    );
    section.append(list);
  }
  return section;
}

function getOperation(anchor: string):
  | {
      metadata: ApiOperation;
      item: JsonObject;
      operation: JsonObject;
    }
  | undefined {
  if (model === undefined) {
    return undefined;
  }
  const metadata = model.operations.find(
    (candidate) => candidate.anchor === anchor,
  );
  if (metadata === undefined) {
    return undefined;
  }
  const paths = isObject(model.specification.paths)
    ? model.specification.paths
    : {};
  const item = paths[metadata.path];
  if (!isObject(item)) {
    return undefined;
  }
  const operation = item[metadata.method.toLowerCase()];
  if (!isObject(operation)) {
    return undefined;
  }
  return { metadata, item, operation };
}

function renderOperation(anchor: string): HTMLElement {
  const found = getOperation(anchor);
  if (found === undefined) {
    return renderNotFound();
  }
  const { metadata, item, operation } = found;
  const sourceFile = metadata.sourceFile;
  const page = element("article", "doc-page operation-page");
  page.append(
    element("p", "eyebrow", metadata.tags.join(" · ") || locale.apiReference),
  );
  const titleRow = element("div", "operation-title-row");
  titleRow.append(
    element(
      "span",
      `method-badge method--${metadata.method.toLowerCase()}`,
      metadata.method,
    ),
    sectionHeading(metadata.summary ?? metadata.path, 1),
  );
  if (metadata.deprecated) {
    titleRow.append(element("span", "deprecated-label", locale.deprecated));
  }
  page.append(titleRow);
  const pathRow = element("div", "operation-path-row");
  pathRow.append(element("code", "path-code", metadata.path));
  addCopyButton(pathRow, metadata.path, locale.copyPath);
  page.append(pathRow);
  addParagraph(page, operation.description ?? metadata.description);

  const sections = element("div", "operation-sections");
  sections.append(
    renderParameters(item, operation, sourceFile),
    renderRequestBody(operation, sourceFile),
    renderResponses(operation, sourceFile),
    renderSecurity(operation),
  );
  page.append(sections);
  return page;
}

function renderSchemaIndex(): HTMLElement {
  const page = element("article", "doc-page");
  page.append(
    element("p", "eyebrow", locale.apiReference),
    sectionHeading(locale.schemasHeading, 1),
  );
  if (model?.schemas.length === 0) {
    page.append(element("p", "muted", locale.noSchemas));
    return page;
  }
  const list = element("ul", "schema-index");
  for (const name of model?.schemas ?? []) {
    const item = element("li");
    item.append(createLink(name, routeHref("schema", name), "text-link"));
    list.append(item);
  }
  page.append(list);
  return page;
}

function parseRoute(): { kind: string; key: string; fragment?: string } {
  const rawHash = window.location.hash.slice(1);
  const fragmentIndex = rawHash.indexOf("#");
  const rawRoute =
    fragmentIndex < 0 ? rawHash : rawHash.slice(0, fragmentIndex);
  const rawFragment =
    fragmentIndex < 0 ? undefined : rawHash.slice(fragmentIndex + 1);
  const parts = rawRoute.replace(/^\/+/, "").split("/");
  try {
    return {
      kind: parts[0] ?? "",
      key: decodeURIComponent(parts.slice(1).join("/")),
      ...(rawFragment === undefined
        ? {}
        : { fragment: decodeURIComponent(rawFragment) }),
    };
  } catch {
    return { kind: "", key: "" };
  }
}

function renderRoute(focusPage = false): void {
  if (model === undefined || main === null) {
    return;
  }
  const route = parseRoute();
  if (route.kind === "main-content") {
    main.focus();
    return;
  }
  let page: HTMLElement;
  let pageTitle = model.api.title;
  if (route.kind === "" || route.kind === "overview") {
    page = renderOverview();
  } else if (route.kind === "guide") {
    page = renderGuide(route.key);
    pageTitle =
      model.guides.find((guide) => guide.slug === route.key)?.title ??
      locale.notFound;
  } else if (route.kind === "operation") {
    page = renderOperation(route.key);
    const operation = model.operations.find(
      (candidate) => candidate.anchor === route.key,
    );
    pageTitle = operation?.summary ?? operation?.path ?? locale.notFound;
  } else if (route.kind === "schema") {
    page = renderSchemaPage(route.key);
    pageTitle = model.schemas.includes(route.key) ? route.key : locale.notFound;
  } else if (route.kind === "schemas") {
    page = renderSchemaIndex();
    pageTitle = locale.schemasHeading;
  } else {
    page = renderNotFound();
    pageTitle = locale.notFound;
  }
  document.title = `${pageTitle} — ${model.api.title}`;
  main.replaceChildren(page);
  updateActiveNavigation();
  const fragmentTarget =
    route.fragment === undefined || route.fragment === ""
      ? undefined
      : main.querySelector<HTMLElement>(`#${CSS.escape(route.fragment)}`);
  const focusTarget = fragmentTarget ?? page.querySelector<HTMLElement>("h1");
  if (focusPage && focusTarget !== null && focusTarget !== undefined) {
    focusTarget.tabIndex = -1;
    focusTarget.focus({ preventScroll: true });
  }
  if (route.fragment !== undefined && route.fragment !== "") {
    requestAnimationFrame(() => {
      fragmentTarget?.scrollIntoView();
    });
  } else {
    main.scrollTop = 0;
  }
  closeMobileNavigation();
}

function updateActiveNavigation(): void {
  if (navigation === null) {
    return;
  }
  const rawHash = window.location.hash;
  const fragmentIndex = rawHash.indexOf("#", 1);
  const current =
    fragmentIndex < 0 ? rawHash || "#" : rawHash.slice(0, fragmentIndex);
  for (const link of navigation.querySelectorAll<HTMLAnchorElement>("a")) {
    if (link.hash === current) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

function addNavSection(
  title: string,
  items: Array<{ label: string; href: string; detail?: string }>,
): HTMLElement {
  const section = element("section", "nav-section");
  section.append(element("h2", "nav-heading", title));
  if (items.length === 0) {
    section.append(element("p", "nav-empty", locale.noResults));
  } else {
    const list = element("ul", "nav-list");
    for (const item of items) {
      const row = element("li", "nav-item");
      const link = createLink(item.label, item.href, "nav-link");
      if (item.detail !== undefined) {
        link.append(element("span", "nav-detail", item.detail));
      }
      row.append(link);
      list.append(row);
    }
    section.append(list);
  }
  return section;
}

function makeSearchEntries(): SearchEntry[] {
  if (model === undefined) {
    return [];
  }
  const entries: SearchEntry[] = model.guides.map((guide) => ({
    label: guide.title,
    detail: locale.guide,
    href: routeHref("guide", guide.slug),
    haystack: `${guide.title} ${guide.file} ${guide.content}`.toLowerCase(),
  }));
  for (const operation of model.operations) {
    const detail = `${operation.method} ${operation.path}`;
    entries.push({
      label: operation.summary ?? detail,
      detail,
      href: routeHref("operation", operation.anchor),
      haystack:
        `${detail} ${operation.operationId ?? ""} ${operation.summary ?? ""} ${operation.description ?? ""} ${operation.tags.join(" ")}`.toLowerCase(),
    });
  }
  for (const name of model.schemas) {
    const components = isObject(model.specification.components)
      ? model.specification.components
      : {};
    const schemas = isObject(components.schemas) ? components.schemas : {};
    entries.push({
      label: name,
      detail: locale.schemasHeading,
      href: routeHref("schema", name),
      haystack: `${name} ${jsonLabel(schemas[name])}`.toLowerCase(),
    });
  }
  return entries;
}

function renderNavigation(): void {
  if (navigation === null || model === undefined) {
    return;
  }
  const query = searchInput?.value.trim().toLowerCase() ?? "";
  navigation.replaceChildren();
  navigation.append(createLink(locale.overview, "#", "nav-overview"));
  if (query !== "") {
    const matches = searchEntries
      .filter((entry) => entry.haystack.includes(query))
      .slice(0, 40);
    const results = addNavSection(
      `${locale.searchResults} · ${locale.searchCount(matches.length)}`,
      matches.map((entry) => ({
        label: entry.label,
        detail: entry.detail,
        href: entry.href,
      })),
    );
    navigation.append(results);
    const liveCount = element(
      "span",
      "visually-hidden",
      locale.searchCount(matches.length),
    );
    liveCount.setAttribute("aria-live", "polite");
    navigation.append(liveCount);
  } else {
    navigation.append(
      addNavSection(
        locale.guides,
        model.guides.map((guide) => ({
          label: guide.title,
          href: routeHref("guide", guide.slug),
        })),
      ),
    );

    const untagged = "\0untagged";
    const tagNames = model.api.tags.map((tag) => tag.name);
    for (const operation of model.operations) {
      for (const tag of operation.tags) {
        if (!tagNames.includes(tag)) {
          tagNames.push(tag);
        }
      }
    }
    if (model.operations.some((operation) => operation.tags.length === 0)) {
      tagNames.push(untagged);
    }
    const apiSection = element("section", "nav-section");
    apiSection.append(element("h2", "nav-heading", locale.api));
    if (model.operations.length === 0) {
      apiSection.append(element("p", "nav-empty", locale.noOperations));
    }
    for (const tag of tagNames) {
      const operations = model.operations.filter((operation) =>
        tag === untagged
          ? operation.tags.length === 0
          : operation.tags.includes(tag),
      );
      if (operations.length === 0) {
        continue;
      }
      apiSection.append(
        element("h3", "nav-subheading", tag === untagged ? "Other" : tag),
      );
      const list = element("ul", "nav-list");
      for (const operation of operations) {
        const row = element("li", "nav-item");
        const link = createLink(
          operation.summary ?? `${operation.method} ${operation.path}`,
          routeHref("operation", operation.anchor),
          "nav-link",
        );
        link.append(
          element(
            "span",
            `nav-method method--${operation.method.toLowerCase()}`,
            operation.method,
          ),
          element("span", "nav-detail", operation.path),
        );
        row.append(link);
        list.append(row);
      }
      apiSection.append(list);
    }
    apiSection.append(
      createLink(
        locale.schemasHeading,
        routeHref("schemas", "all"),
        "nav-link nav-schema-index",
      ),
    );
    navigation.append(apiSection);
  }
  updateActiveNavigation();
}

function initModel(data: DocumentationModel): void {
  model = data;
  locale = translations[data.uiLocale];
  searchEntries = makeSearchEntries();
  if (skipLink !== null) {
    skipLink.textContent = locale.skip;
  }
  searchForm?.setAttribute("aria-label", locale.searchLabel);
  if (searchInput !== null) {
    searchInput.setAttribute("aria-label", locale.searchLabel);
    searchInput.placeholder = locale.searchPlaceholder;
  }
  if (menuToggle !== null) {
    menuToggle.textContent = locale.menu;
    menuToggle.setAttribute("aria-label", locale.menu);
  }
  navigation?.setAttribute("aria-label", locale.apiReference);
  renderNavigation();
  renderRoute();
}

async function loadDocumentation(): Promise<void> {
  if (main === null) {
    throw new Error("Documentation root element is missing.");
  }
  try {
    const response = await fetch("openapi-doc-data.json", {
      credentials: "same-origin",
    });
    if (!response.ok) {
      throw new Error(
        `Documentation data request failed (${response.status}).`,
      );
    }
    const data: unknown = await response.json();
    const parsed = getModel(data);
    if (parsed === undefined) {
      throw new Error("Documentation data has an invalid structure.");
    }
    initModel(parsed);
  } catch (error) {
    console.error("Could not load generated documentation.", error);
    const message = element("section", "load-error");
    message.append(
      sectionHeading(locale.loadFailed, 1),
      element("p", "", error instanceof Error ? error.message : String(error)),
    );
    main.replaceChildren(message);
  }
}

window.addEventListener("hashchange", () => renderRoute(true));
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && sidebar?.classList.contains("is-open")) {
    closeMobileNavigation();
    menuToggle?.focus();
  }
});
searchInput?.addEventListener("input", renderNavigation);
searchForm?.addEventListener("submit", (event) => {
  event.preventDefault();
});
function closeMobileNavigation(): void {
  sidebar?.classList.remove("is-open");
  navBackdrop?.setAttribute("hidden", "");
  menuToggle?.setAttribute("aria-expanded", "false");
  if (menuToggle !== null) {
    menuToggle.textContent = locale.menu;
    menuToggle.setAttribute("aria-label", locale.menu);
  }
}

navBackdrop?.addEventListener("click", closeMobileNavigation);
menuToggle?.addEventListener("click", () => {
  if (sidebar === null || menuToggle === null) {
    return;
  }
  const open = !sidebar.classList.contains("is-open");
  sidebar.classList.toggle("is-open", open);
  if (navBackdrop !== null) {
    if (open) {
      navBackdrop.removeAttribute("hidden");
    } else {
      navBackdrop.setAttribute("hidden", "");
    }
  }
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.textContent = open ? locale.closeMenu : locale.menu;
  menuToggle.setAttribute("aria-label", menuToggle.textContent);
});

void loadDocumentation();
