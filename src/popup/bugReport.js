import template from "../../.github/ISSUE_TEMPLATE/bug_report.md";
import { getExtractor } from "../extractors";

async function browserDescription() {
  if (globalThis.browser?.runtime?.getBrowserInfo) {
    const { name, version } = await browser.runtime.getBrowserInfo();
    return `${name} ${version}`;
  }

  const agent = navigator.userAgent;
  const edge = agent.match(/Edg\/([\d.]+)/);
  if (edge) return `Edge ${edge[1]}`;
  const chromium = agent.match(/Chrome\/(\d+)/);
  if (!chromium) return "Unknown";
  const brave = await navigator.brave?.isBrave?.();
  return `${brave ? "Brave / " : ""}Chromium ${chromium[1]}`;
}

function supportedPage(tabUrl, hosts) {
  if (!tabUrl) return;
  const { origin, pathname, search, hash } = new URL(tabUrl);
  // Some extractor patterns are unanchored. Verify the actual origin separately.
  if (!hosts.some(pattern => pattern.startsWith(origin + "/"))) return;
  if (pathname.includes("://")) return;
  const url = origin + pathname;
  // ISFDB requires a query to match. Never match an embedded URL or share the query.
  const suffix = search + hash;
  const extractor = getExtractor(url) ?? (!suffix.includes("://") && getExtractor(url + suffix));
  if (extractor) return { url, name: extractor._name };
}

export async function buildBugReportUrl(tabUrl, settings) {
  const runtime = globalThis.browser?.runtime ?? chrome.runtime;
  const { version, host_permissions } = runtime.getManifest();
  const page = supportedPage(tabUrl, host_permissions);
  const { os } = await runtime.getPlatformInfo();
  const platforms = { mac: "macOS", win: "Windows", linux: "Linux", cros: "ChromeOS", android: "Android" };
  const diagnostics = [
    "**Environment**",
    `- OS: ${platforms[os] ?? os}`,
    `- Browser: ${await browserDescription()}`,
    `- Marian version: ${version}`,
    `- Extractor: ${page?.name ?? "None detected"}`,
    "",
    "**Marian settings**",
    `- Hyphenate ISBNs: ${settings.hyphenateIsbn}`,
    `- Date format: ${settings.dateFormat}`,
    `- Filter out non-Hardcover fields: ${settings.filterNonHardcover}`,
    `- Always display non-present Hardcover fields: ${settings.keepFields}`,
  ].join("\n");

  const body = template.replace(/^---\r?\n[\s\S]*?\r?\n---\s*/, "")
    .replace(/^\*\*Desktop .*?(?=^\*\*Additional context)/ms, () => diagnostics + "\n\n")
    .replace(/^Examples of pages .*$/m, placeholder => page?.url ?? placeholder);

  const issue = new URL("https://github.com/jacobtender/marian-extension/issues/new");
  issue.search = new URLSearchParams({ title: "[BUG] ", labels: "bug", body });
  return issue.href;
}
