'use client';
// update 9: "Our role" and "Lead Applicant / Lead Bidder Organization" inputs for a form.
// Plain form fields (names below) so the server action reads them; this only shows the extra boxes when "Other" is picked.
import { useState } from 'react';
import { APPLICANT_KINDS, APPLICANT_TYPES, ORG_TYPES, OUR_ROLES, applicantLabel, roleLabel, type LeadApplicant, type LeadType } from '@/lib/types';

export function RoleFields({ type, role, roleOther, applicant, showApplicant = true }: { type: LeadType; role?: string | null; roleOther?: string | null; applicant?: LeadApplicant; showApplicant?: boolean }) {
  const [r, setR] = useState(role || 'Lead');
  const [kind, setKind] = useState<string>(applicant?.kind || 'NCPL');
  const known = (ORG_TYPES as readonly string[]).includes(applicant?.org_type || '');
  const [orgType, setOrgType] = useState<string>(applicant?.org_type ? (known ? applicant.org_type : 'Custom') : '');
  return (
    <div className="rolefields">
      <fieldset className="chips">
        <legend>Our role</legend>
        {OUR_ROLES.map(x => <label key={x} className={`chipradio${r === x ? ' on' : ''}`}><input type="radio" name="our_role" value={x} checked={r === x} onChange={() => setR(x)} />{roleLabel(type, x)}</label>)}
      </fieldset>
      {r === 'Other' ? <input type="text" name="our_role_other" required maxLength={80} defaultValue={roleOther || ''} placeholder="Describe our role" aria-label="Describe our role" /> : null}
      {showApplicant && APPLICANT_TYPES.includes(type) ? (
        <>
          <fieldset className="chips">
            <legend>{applicantLabel(type)}</legend>
            {APPLICANT_KINDS.map(k => <label key={k} className={`chipradio${kind === k ? ' on' : ''}`}><input type="radio" name="applicant_kind" value={k} checked={kind === k} onChange={() => setKind(k)} />{k}</label>)}
          </fieldset>
          {kind === 'Other' ? (
            <div style={{ display: 'grid', gap: 8 }}>
              <input type="text" name="applicant_name" required maxLength={160} defaultValue={applicant?.name || ''} placeholder="Organization name" aria-label="Organization name" />
              <fieldset className="chips">
                <legend className="sr-only">Organization type</legend>
                {[...ORG_TYPES, 'Custom'].map(o => <label key={o} className={`chipradio${orgType === o ? ' on' : ''}`}><input type="radio" name="applicant_org_type" value={o} checked={orgType === o} onChange={() => setOrgType(o)} required />{o === 'Custom' ? 'Custom…' : o}</label>)}
              </fieldset>
              {orgType === 'Custom' ? <input type="text" name="applicant_org_custom" required maxLength={60} defaultValue={known ? '' : applicant?.org_type || ''} placeholder="Organization type, e.g. Hospital trust" aria-label="Custom organization type" /> : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
