import { hasAsciiControlChar, isSafeSurfaceUrl } from "@greyboxed/contracts";

const ALLOWED_HTML_TAGS = new Set([
  "div",
  "span",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "nav",
  "button",
  "label",
  "input",
  "textarea",
  "ul",
  "ol",
  "li",
  "a",
  "img",
  "strong",
  "em",
  "b",
  "i",
  "code",
  "pre",
  "br",
  "hr",
  "small",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "form",
  "fieldset",
  "legend",
  "meter",
  "progress",
  "svg",
  "path",
  "circle",
  "rect",
  "line",
]);

const URL_ATTRIBUTES = new Set(["href", "src", "action", "formaction", "xlink:href"]);
const SAFE_DATA_IMAGE_URL = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,[a-z0-9+/=]+$/i;
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

export interface SanitizableAttribute {
  readonly name: string;
  readonly value: string;
}

interface SanitizableParent {
  readonly childNodes: ArrayLike<SanitizableNode>;
}

interface SanitizableNode extends SanitizableParent {
  readonly nodeType: number;
  remove(): void;
}

interface SanitizableElement extends SanitizableNode {
  readonly tagName: string;
  readonly attributes: ArrayLike<SanitizableAttribute>;
  removeAttribute(name: string): void;
}

interface SanitizableTemplate {
  innerHTML: string;
  readonly content: SanitizableParent & {
    cloneNode(deep: boolean): unknown;
  };
}

function isSafeInlineAttrUrl(attrName: string, rawValue: string): boolean {
  if (hasAsciiControlChar(rawValue)) {
    return false;
  }
  const trimmed = rawValue.trim();
  if (attrName === "src" && SAFE_DATA_IMAGE_URL.test(trimmed)) {
    return true;
  }
  return isSafeSurfaceUrl(trimmed);
}

function isSanitizableElement(node: SanitizableNode): node is SanitizableElement {
  return (
    node.nodeType === ELEMENT_NODE &&
    typeof Reflect.get(node, "tagName") === "string" &&
    "attributes" in node &&
    typeof Reflect.get(node, "removeAttribute") === "function"
  );
}

export function isSanitizableTemplate(value: unknown): value is SanitizableTemplate {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (!("innerHTML" in value) || !("content" in value)) {
    return false;
  }
  const content: unknown = Reflect.get(value, "content");
  return (
    typeof content === "object" &&
    content !== null &&
    "childNodes" in content &&
    typeof Reflect.get(content, "cloneNode") === "function"
  );
}

function sanitizeElementAttributes(element: SanitizableElement): void {
  const attrs = Array.from(element.attributes);
  for (const attr of attrs) {
    const lowerName = attr.name.toLowerCase();
    if (lowerName.startsWith("on") || lowerName === "srcdoc") {
      element.removeAttribute(attr.name);
      continue;
    }
    if (URL_ATTRIBUTES.has(lowerName) && !isSafeInlineAttrUrl(lowerName, attr.value)) {
      element.removeAttribute(attr.name);
    }
  }
}

/**
 * Recursively strips disallowed tags, `on*` event handlers, `srcdoc`, and unsafe URLs
 * from a parsed DOM subtree in place using an explicit allowlist.
 */
export function sanitizeNodeChildren(parent: SanitizableParent): void {
  const children = Array.from(parent.childNodes);
  for (const child of children) {
    if (child.nodeType === TEXT_NODE) {
      continue;
    }
    if (!isSanitizableElement(child)) {
      child.remove();
      continue;
    }
    const tag = child.tagName.toLowerCase();
    if (!ALLOWED_HTML_TAGS.has(tag)) {
      child.remove();
      continue;
    }
    sanitizeElementAttributes(child);
    sanitizeNodeChildren(child);
  }
}
