/**
 * The page colour in each theme (--color-paper in globals.css), for the browser's own bars. A plain
 * module, not the "use client" theme button, so the server layout can read it too.
 */
export const PAPER = { dark: "#0e0f12", light: "#f5f5f2" } as const;
