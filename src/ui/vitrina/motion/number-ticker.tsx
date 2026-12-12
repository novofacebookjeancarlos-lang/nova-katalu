/* Adapted from Magic UI Number Ticker (MIT). See docs/third-party. */
import { useEffect, useRef } from "react";
import { useInView, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { money } from "../../../lib/brand";

export function MoneyTicker({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref, { once: true });
  const reduced = useReducedMotion();
  const target = useMotionValue(value);
  const spring = useSpring(target, { damping: 34, stiffness: 130 });

  useEffect(() => spring.on("change", latest => {
    if (ref.current) ref.current.textContent = money(Math.round(latest));
  }), [spring]);

  useEffect(() => {
    if (reduced || !visible) {
      target.jump(value);
      spring.jump(value);
    } else {
      target.set(value);
    }
  }, [reduced, spring, target, value, visible]);

  return <><span className="sr-only">{money(value)}</span><span ref={ref} aria-hidden="true">{money(value)}</span></>;
}
