# Workflow Dashboard rules

- This route owns the Workflow Dashboard/list and entry into workflow configuration. Keep the create modal's three choices aligned with current product behavior and tests; do not silently add a fourth creation path.
- Configuration is a three-step wizard: information, flow design, and review/apply/activate. Preserve draft safety and validation before activation.
- Runtime V2 step types are exactly `APPROVAL`, `INTERNAL_ELECTRONIC_SIGN`, `USB_TOKEN_SIGN`, and `EXTERNAL_SIGN`; labels come from the shared runtime UX mapping.
- The UI must not infer a signing method from a label, participant, document status or legacy field. Render/send the explicit workflow step type and let backend policy enforce it.
- Do not add manual signers that contradict the workflow. Participants come from configured assignments; external details fill an external placeholder rather than bypassing it.
- Accessibility: keyboard-operable dialogs/wizard, labelled inputs, visible focus, semantic status/error text, and no color-only meaning. Preserve dialog focus management.
- Responsive: list, modal, three-column designer and review must remain usable at mobile/tablet/desktop widths without clipped actions.
- Tests: run frontend lint and typecheck plus focused Playwright coverage for workflow list/configuration, step-type rendering, modal/wizard keyboard behavior and responsive flows.
