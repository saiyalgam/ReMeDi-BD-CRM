'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { featureSeenAction } from '@/app/onboarding-actions';

export interface NavItem { href: string; label: string; count?: number; color?: string; icon?: ReactNode; match?: string; alert?: boolean;
  /** data-tour anchor for the product tour */ tour?: string;
  /** feature key: shows a "New" badge until the person opens it */ feature?: string; isNew?: boolean }

export function NavLinks({ title, items, collapsible = false }: { title: string; items: NavItem[]; collapsible?: boolean }) {
  const path = usePathname();
  const [opened, setOpened] = useState<string[]>([]); // hide a "New" badge as soon as it is clicked
  const sp = useSearchParams();
  const current = path + (sp.toString() ? '?' + sp.toString() : '');
  const isActive = (it: NavItem) => {
    if (it.match) return path === it.match || path.startsWith(it.match + '/');
    const [p, q] = it.href.split('?');
    if (p !== path) return false;
    if (!q) return !sp.get('type') && !sp.get('assignee') && !sp.get('q');
    return new URLSearchParams(q).toString().split('&').every(kv => current.includes(kv));
  };
  const nav = (
    <nav className="navgroup" aria-label={title}>
      {!collapsible ? <small>{title}</small> : null}
      {items.map(it => (
        <Link key={it.href} href={it.href} className="navlink" aria-current={isActive(it) ? 'page' : undefined} data-tour={it.tour}
          onClick={it.isNew && it.feature ? () => { setOpened(o => [...o, it.feature!]); void featureSeenAction(it.feature!); } : undefined}>
          <span className="lbl">{it.icon}{it.color ? <i className="dot" style={{ background: it.color }} aria-hidden="true" /> : null}{it.label}{it.isNew && !opened.includes(it.feature || '') ? <span className="newpill">New</span> : null}</span>
          {it.count != null ? <span className={`count${it.alert ? ' alert' : ''}`}>{it.count > 9 ? '9+' : it.count}{it.alert && it.href === '/followups' ? ' due' : ''}</span> : null}
        </Link>
      ))}
    </nav>
  );
  return collapsible ? <details className="nav-disclosure" key={path} open={items.some(isActive)}><summary>{title}</summary>{nav}</details> : nav;
}
