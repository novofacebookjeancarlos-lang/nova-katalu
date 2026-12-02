# Reusable interaction sources
- Magic UI (2ef6969696aa8ddea19dbaf9a77536285e318694): actual RippleButton source adapted to local CSS, scroll progress behavior ported from Motion to native scroll. https://github.com/magicuidesign/magicui/tree/2ef6969696aa8ddea19dbaf9a77536285e318694
- drk/motion (497b141cedce741cc0d82b4605577106980e48fe): switch CSS reused, tabs nextIndex reused with React-controlled measured indicator. https://github.com/drkxbt/motion/tree/497b141cedce741cc0d82b4605577106980e48fe
- shadcn-admin (0b401cae16ef309cf79a1fe1638f46c4778f06fa): navigation progress uses the same TanStack pending status with local renderer, dialog transition adapted to existing native dialog. https://github.com/satnaing/shadcn-admin/tree/0b401cae16ef309cf79a1fe1638f46c4778f06fa
MIT notices retained. No dependency or lockfile changes; no upstream DOM mutators attached to React-managed nodes. Remaining full-page redesigns not represented as complete.
