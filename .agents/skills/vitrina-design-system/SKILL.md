---
name: vitrina-design-system
description: Mandatory visual reference and acceptance process for Vitrina UI redesign.
---
# Vitrina visual system
Use the owner-approved Remote flow as the primary visual reference: https://mobbin.com/flows/5feb96ae-a312-46ea-ae3e-fd9177463f31

The requested target is maximum visual fidelity while retaining Vitrina branding, Portuguese copy and existing functional contracts. Do not substitute unrelated design references. Do not invent exact colors, fonts, measurements or unseen screens. Owner supplied Remote Web Onboarding.zip with 25 PNG screenshots, inspected as a contact sheet. Verified screenshot color samples: sidebar #173C98, main canvas #F3F5F9. The main action blue is approximated by #2E61ED; typography is Inter with system fallbacks until font identity is confirmed. Reusable styles live in src/styles/remote-auth.css, remote-workspace.css, remote-merchant-components.css, remote-control.css and remote-settings.css. Screen 01: purple landing page (deferred). 02–09: split layout, dark blue left rail approximately one third, white centered registration form, rounded blue CTA, curved pale footer, inline validation and loading. 10–19: dark blue progress rail, pale gray main area, centered compact onboarding form, select menus, consent and disabled/loading CTA. 20–21: email confirmation modal over dimmed dashboard. 22–23: centered verification loading/success on pale gray. 24–25: white navigation sidebar, pale gray dashboard canvas, compact header, alert strip and white cards. Login and detailed administrative pages are not directly depicted; adapt the observed component language and label extrapolations. Do not copy Remote branding or Mobbin watermark.

## Sequence
Authentication, onboarding, merchant dashboard, products, orders, customers, billing, settings, Control, then landing page last. Preserve production Katálu and the dedicated Vitrina backend.

## Acceptance
Inventory each reference screenshot and target route; record source, viewport, tokens and component states. Centralize verified typography, color, spacing, radius and shadow tokens. Reuse components. Preserve loading, empty, error, permission and success states. Validate keyboard navigation, contrast and responsive layouts. Compare browser captures against actual references. Run npm run check, npm test, npm run build and npm run check:ui before publication. Record discrepancies and unsupported screens; never claim pixel-perfect fidelity without comparison.

## Implementation log (December 1, 2026)
Login and sign-up rebuilt in src/routes/acesso.tsx. Merchant navigation and onboarding stage rail updated in src/components/merchant/navigation.tsx. Merchant pages, product editor, orders, appearance and billing now use the Remote-inspired component styling. Control has a redesigned sidebar and KPI panels. Account and subscription use src/components/remote-settings-shell.tsx. Landing page is now rebuilt as the final stage using screenshot 01 in src/routes/index.tsx and src/styles/remote-landing.css; keep reference flow labels and do not reintroduce the legacy hero. Avoid modifying payment and Supabase business logic during visual work.
