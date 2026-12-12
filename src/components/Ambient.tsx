/**
 * The background behind every page: soft colour fields on one slowly drifting layer, and a faint dot grid.
 * Pure CSS (no script), so it shows on first paint and costs nothing to hydrate.
 */
export function Ambient() {
  return (
    <div aria-hidden className="ambient">
      <div className="ambient-field" />
      <div className="ambient-grid" />
    </div>
  );
}
