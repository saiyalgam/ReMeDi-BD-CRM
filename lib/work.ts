import { CLOSED_STAGES, type AccessRule, type Lead, type Member } from '@/lib/types';

export function isOpenWork(lead: Lead): boolean {
  return lead.verification === 'Correct' && !CLOSED_STAGES.includes(lead.stage) && lead.decision !== 'No-go';
}

export function activeMemberIds(members: Member[], access: AccessRule[]): Set<string> {
  const patterns = access.map(rule => rule.pattern.toLowerCase());
  return new Set(members.filter(member => {
    const email = member.email.trim().toLowerCase();
    return patterns.some(pattern => pattern === email || (pattern.startsWith('@') && email.endsWith(pattern)));
  }).map(member => member.id));
}

export function byDeadline(a: Lead, b: Lead): number {
  if (a.deadline === b.deadline) return b.id - a.id;
  if (!a.deadline) return 1;
  if (!b.deadline) return -1;
  return a.deadline.localeCompare(b.deadline);
}
