/**
 * An error, as a letter or a GitHub issue that is already written: what went
 * wrong, how often, and what it runs on. Nothing is sent by itself. GitHub is
 * public, so no address of a page is in it, not even the site's name; a letter
 * may name the site.
 */
import { issueLink, mailLink } from "../links.js";

/** Addresses out of what Chrome said about it. */
export const withoutAddresses = (text) => String(text || "").replace(/\b(?:https?|file|chrome-extension|blob|data):[^\s"'<>)]+/gi, "[address]").trim();

export function siteOfIssue(issue) {
  try {
    return issue.source ? new URL(issue.source).hostname : "";
  } catch {
    return "";
  }
}

/** The words of the report. `site`: may it name the site? */
export function reportText(issue, { site = false } = {}) {
  const said = [...new Set([withoutAddresses(issue.detail), withoutAddresses(issue.raw)])].filter(Boolean);
  return [
    issue.title,
    "",
    ...said.map((line) => `> ${line.replace(/\n+/g, " ")}`),
    ...(issue.count > 1 ? ["", `It happened ${issue.count} times.`] : []),
    ...(site && siteOfIssue(issue) ? ["", `On ${siteOfIssue(issue)}`] : []),
    "",
    "What I was doing (if you remember):",
    "",
  ].join("\n");
}

export const reportLinks = (issue, about) => ({
  github: issueLink({ kind: "problem", text: reportText(issue), about }),
  mail: mailLink({ kind: "problem", text: reportText(issue, { site: true }), about }),
});
