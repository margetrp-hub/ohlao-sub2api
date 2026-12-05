import { createElement, type IconNode } from "lucide";

export function icon(node: IconNode, size = 18): string {
  return createElement(node, {
    width: size,
    height: size,
    "stroke-width": 1.85,
    "aria-hidden": "true",
  }).outerHTML;
}

export function escapeHTML(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
