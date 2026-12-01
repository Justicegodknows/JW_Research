/** Some models repeat a link's URL in 【…】 after it; the link already carries it. */
export function dropBracketedUrls(text: string): string {
  return text.replace(/\s*【https?:\/\/[^】\s]*】/g, "");
}
