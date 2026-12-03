/** Switch whole features on or off while they are being reworked. */
export const FEATURES = {
  /** Journey planner (src/routing): road routes, from the place panel's Directions button or the right-click menu. */
  directions: true,
  /** Watercolour map style (src/map/watercolor.ts) in the layer button and the menu. A prototype: see PLAN.md, Phase 4. */
  watercolor: false,
  /** "Zoom to" and "Share" buttons in the place panel. */
  placeActions: false,
  /** "Nearby" list at the bottom of the place panel. */
  nearby: false,
  /** "Shown from zoom N (detail level N)" line in the place panel (useful while editing data). */
  detailLevel: false,
}
