/* Adapted from Motion Primitives, AnimatedBackground (MIT). See docs/third-party. */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Children, cloneElement, useId, type ComponentProps, type ReactElement } from "react";

type Segment = ReactElement<ComponentProps<"button"> & { "data-id": string }, "button">;

export function AnimatedBackground({ children, activeId }: { children: Segment[]; activeId: string }) {
  const uniqueId = useId();
  const reduce = useReducedMotion();
  return Children.map(children, child => cloneElement(child, {},
    <>
      <AnimatePresence initial={false}>
        {activeId === child.props["data-id"] && <motion.span
          className="vitrina-segment-background" aria-hidden="true"
          layoutId={reduce ? undefined : `background-${uniqueId}`}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={reduce ? { duration: 0 } : { type: "spring", bounce: .12, duration: .38 }}
        />}
      </AnimatePresence>
      <span className="vitrina-segment-label">{child.props.children}</span>
    </>
  ));
}
