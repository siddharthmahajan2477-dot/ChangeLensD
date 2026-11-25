# ChangeLens agent instructions

## Jira UI

- ChangeLens uses Forge Custom UI iframes for the Jira project page and issue panel. Use plain HTML, JavaScript, and CSS bundled with esbuild for all 47 existing features and the optional CRM. Use native HTML and DOM APIs for new and refactored controls. Do not install or introduce React or any `@atlaskit/*` package.
- Use Impeccable in Operate mode for an engaging SaaS workspace with the clarity and responsiveness of modern developer tools. Apply it to layout hierarchy, density, keyboard navigation, and interaction feedback. Follow [DESIGN.md](DESIGN.md) and use Atlassian Design System CSS custom properties directly.
- Initialize Jira theming through Forge Bridge with `view.theme.enable()` before mounting token-dependent UI. Consume the host's semantic variables in CSS, including `var(--ds-surface)`, `var(--ds-text)`, `var(--ds-border)`, and individual properties from the `--ds-space-*` and `--ds-font-*` families. Use official tokens first. Keep explicit light and dark CSS fallbacks limited to an unavailable Jira theme. Keep them centralized in the shared workspace stylesheet.
- Use a sunken canvas, raised work regions, a spotlight search field, eight category accents, semantic status badges, tactile keycaps, and brief hover and press feedback. Respect reduced-motion preferences.
- Validate both Jira iframe surfaces at wide and narrow widths in light and dark mode, including keyboard focus and disabled, loading, selected, and error states.
- Preserve the 47-feature catalog, action and settings search, public Forge resolver contracts, permissions, and existing workflows. Keep CRM separate and optional as specified in [PRODUCT.md](PRODUCT.md).

## Verification

For application changes, run `npm run build`, `npm run check`, and `node --test test-intake/*.test.js test-intake/*.test.mjs test/*.test.mjs`. Report Jira visual verification separately from automated tests. Documentation-only changes stay within the requested documentation files.

Validate untrusted resolver payloads at the shared request boundary. Preserve signed and encrypted values byte-for-byte. Treat Jira account IDs and CRM record IDs according to their own contracts. Validate external URLs before opening them and keep production browser bundles minified without source maps.

Browser mutations use the shared request client. Bind single-use tokens to caller, scope, operation and exact data. Preserve the operation-specific authorization checks after the shared Jira browse check.


### Resolver and storage safeguards

Register each interactive operation in the backend field allowlist. Derive the actor and project from Forge context. Keep Atlassian account IDs opaque and preserve signed and encrypted fields byte-for-byte. Bind write tokens to the original payload, check live permissions, and reserve write capacity before business side effects. Keep private payloads out of diagnostics and the bounded review journal. In the UI, invalidate pending reads when their context changes and retain backend authorization for trusted-click actions.
