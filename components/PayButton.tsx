'use client';
import { useFormStatus } from 'react-dom';

/** A button that costs credits or takes a while: it can only be pressed once per click. */
export function PayButton({ children, busy = 'Working…', primary = false, disabled = false }: { children: React.ReactNode; busy?: string; primary?: boolean; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={`btn${primary ? ' btn-primary' : ''}`} disabled={pending || disabled}>{pending ? busy : children}</button>;
}
