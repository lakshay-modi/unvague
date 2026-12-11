/**
 * The background behind every page: slow-drifting colour fields and a faint dot grid.
 * Pure CSS (no script), so it shows on first paint and costs nothing to hydrate.
 */
export function Ambient() {
  return (
    <div aria-hidden className="ambient">
      <div className="ambient-orb ambient-a" />
      <div className="ambient-orb ambient-b" />
      <div className="ambient-orb ambient-c" />
      <div className="ambient-orb ambient-d" />
      <div className="ambient-grid" />
    </div>
  );
}
