'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** A disclosure whose panel contains actions, such as navigation links or downloads. */
export function ActionPopover({ children, className, tour }: {
  children: ReactNode;
  className: string;
  tour?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const popover = ref.current;
    if (!popover) return;

    function dismissOutside(event: PointerEvent) {
      if (popover?.open && !event.composedPath().includes(popover)) popover.open = false;
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !popover?.open || event.defaultPrevented) return;
      event.preventDefault();
      popover.open = false;
      popover.querySelector('summary')?.focus();
    }

    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('keydown', dismissOnEscape, true);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('keydown', dismissOnEscape, true);
    };
  }, []);

  return (
    <details
      ref={ref}
      className={className}
      data-tour={tour}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          event.currentTarget.open = false;
        }
      }}
      onClickCapture={event => {
        const target = event.target;
        if (target instanceof Element && target.closest('a[href], button')?.closest('details') === event.currentTarget) {
          event.currentTarget.open = false;
        }
      }}
    >
      {children}
    </details>
  );
}
