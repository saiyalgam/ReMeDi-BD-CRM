'use client';

import { useState } from 'react';
import { LEAD_TYPES, VISIBILITIES, type LeadType, type Visibility } from '@/lib/types';

export function NewLeadVisibility({ categories }: { categories: string[] }) {
  const [type, setType] = useState<LeadType>('Tender');
  const [choice, setChoice] = useState<Visibility>();
  const visibility = choice ?? (type === 'Private' ? 'Private' : 'Team');

  return (
    <>
      <div className="two">
        <label className="fld">Type
          <select name="lead_type" value={type} onChange={event => setType(event.target.value as LeadType)}>
            {LEAD_TYPES.map(option => <option key={option}>{option}</option>)}
          </select>
        </label>
        <label className="fld">Category
          <select name="category" defaultValue={categories[0]}>{categories.map(category => <option key={category}>{category}</option>)}</select>
        </label>
      </div>
      <fieldset className="chips">
        <legend>Visibility</legend>
        {VISIBILITIES.map(option => <label className={'chipradio' + (option === visibility ? ' on' : '')} key={option}>
          <input type="radio" name="visibility" value={option} checked={option === visibility} onChange={() => setChoice(option)} />{option}
        </label>)}
      </fieldset>
      {visibility === 'Private' ? <p className="hint-text">Private opportunities are visible to the creator, owner, invitees and admins.</p> : null}
    </>
  );
}
