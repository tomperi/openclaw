// Proportional fonts make a 2-space indent near-invisible, so each depth gets its own glyph.
const BULLET_GLYPHS = ["•", "◦", "▪"] as const;

/** Unordered-list marker and its trailing space for a list nested `depth` levels deep (1 = top). */
export function listBullet(depth: number): string {
  return `${BULLET_GLYPHS[Math.min(Math.max(depth - 1, 0), BULLET_GLYPHS.length - 1)]} `;
}
