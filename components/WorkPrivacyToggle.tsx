'use client';

import { useRouter } from 'next/navigation';

export function WorkPrivacyToggle({ checked, href }: { checked: boolean; href: string }) {
  const router = useRouter();

  return (
    <button
      type="button"
      className="work-privacy-toggle"
      role="switch"
      aria-checked={checked}
      onClick={() => router.push(href, { scroll: false })}
    >
      <span className="work-switch-track" aria-hidden="true" />
      Private only
    </button>
  );
}
