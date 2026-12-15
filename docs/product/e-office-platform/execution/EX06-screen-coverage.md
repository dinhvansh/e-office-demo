# EX06 · M0.09 · Prototype coverage

Draft on feat/ex06-screen-coverage from 829bf17. Owner requested a balanced expansion across groups. Only the offline concept, its map and prototype review tests change. No production permission, route, document, signature, storage or runtime changes. No network requests or persistence for sample edits. Revert the prototype and accompanying tests together.

Local Chromium passed all 14 prototype cases. The coverage test visits 78 distinct entries plus the directory at 390, 768, 1366 and 1920 px. It checks headings, URL fragments, overflow and hidden native selects. Interaction cases exercise filter history, a denial state, two explicit signature confirmations and approval thresholds. TypeScript and focused ESLint passed. Separate desktop and mobile sample captures were inspected. This is not independent visual acceptance or end-to-end verification of a production feature.

See [coverage and limitations](../prototype/screen-map.md). Awaiting owner review of the proposed journeys and mobile layout. Public, legal and identity pages contain design examples only.

## Horizontal layout follow-up

The owner requested a custom left-to-right diagram with no third-party diagram package. Native SVG connectors and HTML controls are embedded in the single prototype file. Tests cover layout, dragging, panning, adding, ordering and keyboard zoom. All 15 prototype tests passed locally. Touch selection and offline loading were also checked. This only affects the EX06 concept. Revert the follow-up independently to restore the vertical layout.
