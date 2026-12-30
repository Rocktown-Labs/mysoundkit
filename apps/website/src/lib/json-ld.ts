/**
 * Serializes structured data for an inline `application/ld+json` script.
 * Escapes `<` so user-supplied text cannot close the script tag.
 */
export const toJsonLd = (data: unknown): string =>
  JSON.stringify(data).replaceAll("<", "\\u003c");
