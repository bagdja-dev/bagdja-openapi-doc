import MarkdownIt, { type Token } from "markdown-it";
import { posix } from "node:path";
import { headingAnchors, type GuideDocument } from "./markdown.js";

type RenderableGuide = GuideDocument & { html: string };

const markdown = new MarkdownIt({
  html: false,
  linkify: false,
});

markdown.validateLink = (href) => {
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(href)?.[1]?.toLowerCase();
  return (
    scheme === undefined || ["http", "https", "mailto", "tel"].includes(scheme)
  );
};
markdown.renderer.rules.image = (tokens, index) =>
  escapeHtml(tokens[index]?.content ?? "");

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function internalGuideHref(
  href: string,
  guide: GuideDocument,
  guides: GuideDocument[],
): string | undefined {
  if (href.startsWith("//")) {
    return undefined;
  }
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(href)?.[1];
  if (scheme !== undefined) {
    return undefined;
  }

  const hashIndex = href.indexOf("#");
  const beforeFragment = hashIndex < 0 ? href : href.slice(0, hashIndex);
  const queryIndex = beforeFragment.indexOf("?");
  const rawPath =
    queryIndex < 0 ? beforeFragment : beforeFragment.slice(0, queryIndex);
  let fragment: string | undefined;
  try {
    fragment =
      hashIndex < 0 ? undefined : decodeURIComponent(href.slice(hashIndex + 1));
  } catch {
    return undefined;
  }
  if (rawPath !== "" && !rawPath.toLowerCase().endsWith(".md")) {
    return undefined;
  }

  let path: string;
  try {
    path =
      rawPath === ""
        ? guide.file
        : posix.normalize(
            rawPath.startsWith("/")
              ? rawPath.slice(1)
              : posix.join(
                  posix.dirname(guide.file),
                  decodeURIComponent(rawPath),
                ),
          );
  } catch {
    return undefined;
  }
  if (path === ".." || path.startsWith("../")) {
    return undefined;
  }
  const target = guides.find((candidate) => candidate.file === path);
  if (target === undefined) {
    return undefined;
  }
  return `#/guide/${encodeURIComponent(target.slug)}${
    fragment === undefined || fragment === ""
      ? ""
      : `#${encodeURIComponent(fragment)}`
  }`;
}

function transformTokens(
  tokens: Token[],
  guide: GuideDocument,
  guides: GuideDocument[],
  headingIds: string[],
  headingIndex: { value: number },
): void {
  for (const token of tokens) {
    if (token.type === "heading_open") {
      token.attrSet(
        "id",
        headingIds[headingIndex.value] ?? `section-${headingIndex.value + 1}`,
      );
      headingIndex.value += 1;
    } else if (token.type === "link_open") {
      const href = token.attrGet("href");
      if (typeof href === "string") {
        const target = internalGuideHref(href, guide, guides);
        if (target !== undefined) {
          token.attrSet("href", target);
        }
      }
    }
    if (token.children !== null) {
      transformTokens(token.children, guide, guides, headingIds, headingIndex);
    }
  }
}

function renderGuide(guide: GuideDocument, guides: GuideDocument[]): string {
  const tokens = markdown.parse(guide.content, {});
  const headingIds = [...headingAnchors(tokens)];
  transformTokens(tokens, guide, guides, headingIds, { value: 0 });
  return markdown.renderer.render(tokens, markdown.options, {});
}

export function renderGuides(guides: GuideDocument[]): RenderableGuide[] {
  return guides.map((guide) => ({
    ...guide,
    html: renderGuide(guide, guides),
  }));
}
