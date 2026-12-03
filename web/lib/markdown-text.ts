/** Some models repeat a link's URL in 【…】 after it; the link already carries it. */
export function dropBracketedUrls(text: string): string {
  return text.replace(/\s*【https?:\/\/[^】\s]*】/g, "");
}

/**
 * gpt-oss writes citations as 【2】 or 【2†L4-L9】; the app's markers are [2].
 * Several in one bracket (【1, 3】) become [1][3].
 */
export function normalizeCitations(text: string): string {
  return text.replace(/【\s*(\d+(?:\s*[,，]\s*\d+)*)(?:†[^】]*)?\s*】/g, (_whole, list: string) =>
    list
      .split(/\s*[,，]\s*/)
      .map((n) => `[${n}]`)
      .join(""),
  );
}
