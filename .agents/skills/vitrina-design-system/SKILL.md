---
name: vitrina-design-system
description: Mandatory visual reference and acceptance process for Vitrina UI redesign.
---
# Vitrina visual system
Use the owner-approved Remote flow as the primary visual reference: https://mobbin.com/flows/5feb96ae-a312-46ea-ae3e-fd9177463f31

The requested target is maximum visual fidelity while retaining Vitrina branding, Portuguese copy and existing functional contracts. Do not substitute unrelated design references. Do not invent exact colors, fonts, measurements or unseen screens. The reference could not be opened during initial setup; visual tokens remain unverified. Obtain actual screenshots before implementing reference-dependent changes.

## Sequence
Authentication, onboarding, merchant dashboard, products, orders, customers, billing, settings, Control, then landing page last. Preserve production Katálu and the dedicated Vitrina backend.

## Acceptance
Inventory each reference screenshot and target route; record source, viewport, tokens and component states. Centralize verified typography, color, spacing, radius and shadow tokens. Reuse components. Preserve loading, empty, error, permission and success states. Validate keyboard navigation, contrast and responsive layouts. Compare browser captures against actual references. Run npm run check, npm test, npm run build and npm run check:ui before publication. Record discrepancies and unsupported screens; never claim pixel-perfect fidelity without comparison.
