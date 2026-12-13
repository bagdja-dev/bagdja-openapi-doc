import MarkdownIt, { type Token } from "markdown-it";
import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import {
  isPathWithin,
  toPosixPath,
  type NavigationPage,
  type ProjectConfig,
} from "./config.js";
import { UserInputError } from "./errors.js";

export interface GuideDocument {
  title: string;
  slug: string;
  file: string;
  content: string;
}

interface MarkdownLink {
  href: string;
  image: boolean;
}

interface ParsedLink {
  path?: string;
  fragment?: string;
}

const linkParser = new MarkdownIt({
  html: false,
  linkify: false,
});
linkParser.validateLink = () => true;
const htmlDetector = new MarkdownIt({
  html: true,
  linkify: false,
});

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function collectLinks(tokens: Token[]): MarkdownLink[] {
  const links: MarkdownLink[] = [];
  const pending = [...tokens];

  while (pending.length > 0) {
    const token = pending.pop();
    if (token === undefined) {
      continue;
    }
    if (token.type === "link_open") {
      const href = token.attrGet("href");
      if (typeof href === "string") {
        links.push({ href, image: false });
      }
    } else if (token.type === "image") {
      const source = token.attrGet("src");
      if (typeof source === "string") {
        links.push({ href: source, image: true });
      }
    }
    if (token.children) {
      pending.push(...token.children);
    }
  }
  return links;
}

function containsRawHtml(tokens: Token[]): boolean {
  const pending = [...tokens];
  while (pending.length > 0) {
    const token = pending.pop();
    if (token === undefined) {
      continue;
    }
    if (token.type === "html_block" || token.type === "html_inline") {
      return true;
    }
    if (token.children) {
      pending.push(...token.children);
    }
  }
  return false;
}

function plainHeadingText(token: Token): string {
  return (token.children ?? [])
    .map((child) => {
      if (["text", "code_inline", "image"].includes(child.type)) {
        return child.content;
      }
      if (child.type === "softbreak" || child.type === "hardbreak") {
        return " ";
      }
      return "";
    })
    .join("");
}

export function headingAnchors(tokens: Token[]): Set<string> {
  const anchors = new Set<string>();
  const counts = new Map<string, number>();

  for (let index = 0; index < tokens.length; index += 1) {
    const heading = tokens[index];
    if (heading?.type !== "heading_open") {
      continue;
    }
    const inline = tokens[index + 1];
    if (inline?.type !== "inline") {
      continue;
    }

    const base =
      plainHeadingText(inline)
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .trim()
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-") || "section";
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  return anchors;
}

function parseLocalLink(href: string): ParsedLink | undefined {
  if (href.startsWith("//")) {
    return undefined;
  }
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(href)?.[1]?.toLowerCase();
  if (scheme !== undefined) {
    if (["http", "https", "mailto", "tel"].includes(scheme)) {
      return undefined;
    }
    throw new UserInputError(
      `Markdown link uses unsupported URL scheme "${scheme}".`,
    );
  }

  const hashIndex = href.indexOf("#");
  const targetAndQuery = hashIndex < 0 ? href : href.slice(0, hashIndex);
  const rawFragment = hashIndex < 0 ? undefined : href.slice(hashIndex + 1);
  const rawPath = targetAndQuery.split("?", 1)[0] ?? "";
  try {
    return {
      ...(rawPath === "" ? {} : { path: decodeURIComponent(rawPath) }),
      ...(rawFragment === undefined
        ? {}
        : { fragment: decodeURIComponent(rawFragment) }),
    };
  } catch {
    throw new UserInputError(
      `Markdown link "${href}" has invalid URL encoding.`,
    );
  }
}

async function validateLocalLink(
  link: MarkdownLink,
  page: NavigationPage,
  contentDir: string,
  currentAnchors: Set<string>,
  contentCache: Map<string, string>,
  anchorCache: Map<string, Set<string>>,
): Promise<void> {
  const parsed = parseLocalLink(link.href);
  if (parsed === undefined) {
    return;
  }

  const candidate =
    parsed.path === undefined
      ? page.absolutePath
      : parsed.path.startsWith("/")
        ? resolve(contentDir, parsed.path.slice(1))
        : resolve(dirname(page.absolutePath), parsed.path);
  if (!isPathWithin(contentDir, candidate)) {
    throw new UserInputError(
      `Markdown file "${page.file}" links outside the content directory: "${link.href}".`,
    );
  }

  let realTarget: string;
  try {
    realTarget = await realpath(candidate);
  } catch (error) {
    const reason = errorText(error);
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      throw new UserInputError(
        `Markdown file "${page.file}" links to a missing local path: "${link.href}".`,
      );
    }
    throw new UserInputError(
      `Cannot resolve local link "${link.href}" in "${page.file}": ${reason}`,
    );
  }
  if (!isPathWithin(contentDir, realTarget)) {
    throw new UserInputError(
      `Markdown file "${page.file}" links outside the content directory: "${link.href}".`,
    );
  }

  let targetStat;
  try {
    targetStat = await stat(realTarget);
  } catch (error) {
    throw new UserInputError(
      `Cannot access local link "${link.href}" in "${page.file}": ${errorText(error)}`,
    );
  }

  if (
    link.image ||
    parsed.fragment === undefined ||
    parsed.fragment === "" ||
    !targetStat.isFile() ||
    extname(realTarget).toLowerCase() !== ".md"
  ) {
    return;
  }

  let targetAnchors =
    realTarget === page.absolutePath
      ? currentAnchors
      : anchorCache.get(realTarget);
  if (targetAnchors === undefined) {
    let targetContent = contentCache.get(realTarget);
    if (targetContent === undefined) {
      try {
        targetContent = await readFile(realTarget, "utf8");
      } catch (error) {
        throw new UserInputError(
          `Cannot read linked Markdown file "${realTarget}": ${errorText(error)}`,
        );
      }
      contentCache.set(realTarget, targetContent);
    }
    targetAnchors = headingAnchors(linkParser.parse(targetContent, {}));
    anchorCache.set(realTarget, targetAnchors);
  }
  if (!targetAnchors.has(parsed.fragment)) {
    throw new UserInputError(
      `Markdown file "${page.file}" links to missing heading "#${parsed.fragment}" in "${link.href}".`,
    );
  }
}

export async function loadGuides(
  config: ProjectConfig,
): Promise<GuideDocument[]> {
  const guides: GuideDocument[] = [];
  const contentCache = new Map<string, string>();
  const anchorCache = new Map<string, Set<string>>();

  for (const page of config.navigation) {
    let content: string;
    try {
      content = await readFile(page.absolutePath, "utf8");
    } catch (error) {
      throw new UserInputError(
        `Cannot read Markdown file "${page.file}": ${errorText(error)}`,
      );
    }

    const htmlTokens = htmlDetector.parse(content, {});
    if (containsRawHtml(htmlTokens)) {
      throw new UserInputError(
        `Markdown file "${page.file}" contains raw HTML, which is not supported.`,
      );
    }

    const tokens = linkParser.parse(content, {});
    if (
      tokens.some(
        (token) => token.type === "heading_open" && token.tag === "h1",
      )
    ) {
      throw new UserInputError(
        `Markdown file "${page.file}" must use headings at level 2 or below; its page title comes from the navigation config.`,
      );
    }

    const anchors = headingAnchors(tokens);
    contentCache.set(page.absolutePath, content);
    anchorCache.set(page.absolutePath, anchors);
    for (const link of collectLinks(tokens)) {
      await validateLocalLink(
        link,
        page,
        config.contentDir,
        anchors,
        contentCache,
        anchorCache,
      );
    }

    guides.push({
      title: page.title,
      slug: page.slug,
      file: toPosixPath(page.file),
      content,
    });
  }
  return guides;
}
