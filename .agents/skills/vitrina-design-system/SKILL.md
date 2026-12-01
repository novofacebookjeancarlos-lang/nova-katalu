---
name: vitrina-design-system
description: Mandatory visual reference and acceptance process for Vitrina UI redesign.
---
# Vitrina visual system

Read the project-specific [Remote design contract](../../../docs/remote-redesign.md) before changing any Vitrina app screen. It inventories all 25 owner-supplied screenshots and records measured color tokens, mapped screens, and acceptance criteria.
Use the owner-approved Remote flow as the primary visual reference: https://mobbin.com/flows/5feb96ae-a312-46ea-ae3e-fd9177463f31

The requested target is maximum visual fidelity while retaining Vitrina branding, Portuguese copy and existing functional contracts. Do not substitute unrelated design references. Do not invent exact colors, fonts, measurements or unseen screens. Owner supplied Remote Web Onboarding.zip with 25 PNG screenshots, inspected as a contact sheet. Measured reference pixels: navy #173C98, canvas #F3F5F9 and blue CTA approximately #2B63F6; typography remains an approximation. Screen 01: purple landing page (deferred). 02–09: split layout, dark blue left rail approximately one third, white centered registration form, rounded blue CTA, curved pale footer, inline validation and loading. 10–19: dark blue progress rail, pale gray main area, centered compact onboarding form, select menus, consent and disabled/loading CTA. 20–21: email confirmation modal over dimmed dashboard. 22–23: centered verification loading/success on pale gray. 24–25: white navigation sidebar, pale gray dashboard canvas, compact header, alert strip and white cards. Login and detailed administrative pages are not directly depicted; adapt the observed component language and label extrapolations. Do not copy Remote branding or Mobbin watermark.

## Sequence
Authentication, onboarding, merchant dashboard, products, orders, customers, billing, settings, Control, then landing page last. Preserve production Katálu and the dedicated Vitrina backend.

## Acceptance
Inventory each reference screenshot and target route; record source, viewport, tokens and component states. Centralize verified typography, color, spacing, radius and shadow tokens. Reuse components. Preserve loading, empty, error, permission and success states. Validate keyboard navigation, contrast and responsive layouts. Compare browser captures against actual references. Run npm run check, npm test, npm run build and npm run check:ui before publication. Record discrepancies and unsupported screens; never claim pixel-perfect fidelity without comparison.
