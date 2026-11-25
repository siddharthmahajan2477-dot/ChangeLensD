---
name: ChangeLens
description: A Jira-native workspace for finding and reviewing software changes.
---

# Design System: ChangeLens

## Overview

ChangeLens is a compact Jira workspace with the pace and clarity of modern developer SaaS. Use Linear and Raycast as references for hierarchy, responsive controls, and keyboard-oriented discovery. Use Impeccable to refine layout, scanning order, progressive disclosure, and interactions. Implement those decisions with native HTML and DOM APIs in Forge Custom UI, styled with Atlassian Design System CSS custom properties. The reference screenshots inform density, restraint, and the list-to-detail rhythm. Jira's theme properties define the rendered visual system.

Both Forge Custom UI iframes use plain HTML, JavaScript, and CSS bundled with esbuild. This is the stack for all 47 existing features and the optional CRM. Initialize Jira theming through Forge Bridge. Do not install or introduce React or any `@atlaskit/*` package.

## Colors

- **Surfaces and text.** Use host CSS properties such as `var(--ds-surface)`, `var(--ds-surface-sunken)`, `var(--ds-text)`, and `var(--ds-text-subtle)`.
- **Controls and focus.** Style native controls with semantic properties such as `var(--ds-border)`, `var(--ds-border-input)`, and `var(--ds-border-focused)`. Provide distinct hover, focus, selected, and disabled states.
- **Category accents.** Preserve all eight category identifiers and their consistent labels. Use Jira accent pairs for blue Intake, purple Work Tracking, teal Evidence, magenta Integrations, orange Reminders, yellow Private Collaboration, lime Release Review, and green Deployment. Each pair combines an accent background and matching legible text. Apply them consistently to small markers and selected context without borrowing the meaning of status tones.
- **Status.** Use native text badges with official success, warning, and danger background and text properties and readable labels. Ready, Pending, and Blocked carry their usual semantic states. Unknown, Unavailable, and Unchecked use neutral treatment. Relationships state their meaning in text.
- **Host theme.** Initialize `view.theme.enable()` before mounting either token-dependent surface. Read Jira’s `--ds-*` CSS properties directly. Centralize theme-aware hex fallbacks for unavailable host tokens. Jira remains the source for the active theme. Verify both Jira themes and switching between them.

## Typography

Use semantic headings and text elements with published properties from the `--ds-font-*` family. Keep a compact hierarchy and sentence case. Feature names, Jira keys, and row titles carry emphasis. Metadata stays secondary with readable contrast.

## Layout

- Compose the compact header, workflow map, and feature directory with native structural HTML, CSS Grid or Flexbox, and published properties from the `--ds-space-*` family. Group secondary settings and shortcuts under View options. Keep every feature reachable and retain Browse All.
- On wide screens show the selected feature alongside its list. In narrower Jira issue panels, open it inline and keep focused controls visible. The existing workspace breakpoint is 620px.
- Use a full feature-row activation target and a separate Pin action. Preserve active context and existing forms when users move among features.
- The Changes workspace and optional CRM use the same list and detail principles. Product scope and the full update list are in [PRODUCT.md](PRODUCT.md).

## Elevation & Depth

Set raised workspace regions and the active detail pane against the Jira sunken canvas. The spotlight search uses the raised surface, a thin Jira border, and the raised shadow. Keep feature rows and controls compact within those regions. Use native dialogs or popovers where appropriate, with accessible focus behavior and Jira elevation and surface properties.

## Shapes

Use native controls and Jira CSS properties for spacing, borders, and radius where available.

## Components

- **Workflow and feature navigation.** Use native navigation landmarks, buttons, links, and labels. Expose focus and selection with visible styles and the appropriate state attributes. Keep category names, counts, and related states readable with color removed.
- **Search and settings.** Use native form controls and associated labels. Action matches sit beneath their parent feature and identify the Jira location. Show the search shortcut using bordered, beveled native `kbd` keycaps.
- **Selection and feedback.** Give previews a heading and location. Keep related-feature links close to the selected record. Selected and pinned states use Jira’s selected background and readable labels. Interactive controls use 140ms ease transitions, a subtle lift on hover-capable devices, and a brief press response. Remove the motion under reduced-motion preferences. Use inline status text and live regions to announce meaningful updates.
- **Tables and review.** Use semantic HTML tables and labeled status badges. Keep issue, owner, state, and evidence in predictable columns, with scrolling contained when needed.
- **Implementation boundary.** Build new and refactored UI with native HTML, plain JavaScript, and CSS. Apply Jira Design System properties to shared CSS rules and preserve esbuild bundling.

## Diagram view

- Use the supplied workflow-canvas screenshots for the visual hierarchy. Arrange the main path left to right with curved connections between visible ports and compact child branches. Use a subtle dotted grid. Keep the surface treatment specific to Diagram and style Workspace with its existing Jira tokens.
- Use the third Diagram mockup as the reference for keeping the selected node and its connections visible above a floating work panel. The panel can sit beside the canvas on wide layouts. On narrow Jira layouts, anchor it at the bottom and give the form its own scroll area. Keep the shared Workspace / Diagram switch visible while the panel is open.
- Give every node the same visual structure for icon, name, connection ports and state. The panel shows the feature's actual record, fields and actions, using the same controls as Workspace. Use a lightly frosted rim and header on the panel, an opaque form surface, and a shallow raised edge on the nodes.
- In light Jira, shade an ivory Diagram canvas softly from blush to pale lavender. In dark Jira, use the selected gray reference strips, left column and third through sixth from the bottom. Use `#1B1B1B` as the darker canvas tone, `#292929` for the lighter part of its shading, `#373737` for raised nodes and `#454746` for the floating tool's solid form surface. Use light text across these charcoal surfaces and check the dotted grid, arrows and focus rings against the local backgrounds. A solid canvas in the selected gray range is an acceptable fallback. Use muted category accents on icons and thin node edges, mauve for selection and connected paths, and peach paper for actionable review notes. Keep semantic warning, error and success colors tied to labeled states.
- Apply the reference's neumorphic button treatment to Diagram controls, including the view switch in Diagram, zoom, Fit to view and floating-window buttons. Use a consistent upper-left highlight and soft lower-right shadow for raised buttons, with shallow inset shadows for pressed and selected states. Keep control outlines, icons, labels and focus rings readable alongside the shadow treatment. Keep the primary action clearly identifiable. Use the same lighting direction for the nodes and retain the frosted rim and opaque form interior on the work panel.
- Follow Jira's active theme and use its border and state tokens where they have sufficient contrast on the Diagram surfaces. Scope the selected charcoal surfaces and light text to Diagram. Check contrast for labels, arrows and focus rings on the actual dotted canvas in both modes. Use an opaque frame where blur is unavailable. Keep shadows subtle and typography consistent with Workspace.

## Do's and Don'ts

- Keep the Jira project page and issue panel usable with keyboard navigation at small and large widths.
- Pair color with text for category, status, and relationship meaning.
- Show actual source data with clear missing, partial, or permission-limited states.
- Verify the visible result inside Jira. Passing application tests cover behavior and do not certify rendered theme fidelity.

### Official references

- [Forge resources and renderers](https://developer.atlassian.com/platform/forge/manifest-reference/resources/)
- [Forge Custom UI theming](https://developer.atlassian.com/platform/forge/design-tokens-and-theming/)
- [Atlassian Design System token reference](https://atlassian.design/components/tokens/)
