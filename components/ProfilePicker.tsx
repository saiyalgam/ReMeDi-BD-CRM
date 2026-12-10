'use client';
// update 9: choose initials (with a colour), an illustrated character, or a photo. A photo is cropped square and
// re-encoded in the browser to a 256 px JPEG, so only a small image (about 15–40 kB) is ever sent or stored.
import { useRef, useState } from 'react';
import { avatarAction } from '@/app/v9-actions';

const COLORS = ['#BCA7FA', '#A3D9B4', '#E8C98B', '#F2A0B5', '#A5C3F5', '#CBB0DE', '#ADA6BA', '#8FD3CF'];
const CHARACTERS = ['🦊', '🐼', '🦉', '🐢', '🐯', '🐨', '🦁', '🐧', '🐙', '🦄', '🐝', '🐳', '🌻', '🌵', '🚀', '⭐'];

async function toJpeg(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Could not read that image.')); i.src = url; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    c.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

export function ProfilePicker({ initials, kind: k0, value: v0, color: c0 }: { initials: string; kind: string; value: string | null; color: string | null }) {
  const [kind, setKind] = useState(k0 || 'initials');
  const [color, setColor] = useState(c0 || COLORS[0]!);
  const [char, setChar] = useState(k0 === 'character' && v0 ? v0 : CHARACTERS[0]!);
  const [photo, setPhoto] = useState(k0 === 'photo' && v0 ? v0 : '');
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const pick = async (f: File | undefined) => {
    setErr('');
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setErr('Choose a JPG, PNG or WebP image.');
    if (f.size > 1024 * 1024) return setErr('That photo is over 1 MB. Pick a smaller one.');
    try { setPhoto(await toJpeg(f)); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read that image.'); }
  };
  return (
    <form action={avatarAction} className="profilepick">
      <input type="hidden" name="return" value="/profile" />
      <div className="preview">
        {kind === 'character' ? <span className="avatar xl char" aria-hidden="true">{char}</span>
          // eslint-disable-next-line @next/next/no-img-element
          : kind === 'photo' && photo ? <img className="avatar xl photo" src={photo} alt="" />
          : <span className="avatar xl" style={{ background: color, color: 'var(--accent-ink)' }} aria-hidden="true">{initials}</span>}
      </div>
      <fieldset className="chips">
        <legend>Picture</legend>
        {[['initials', 'Initials'], ['character', 'Character'], ['photo', 'Photo']].map(([v, l]) => (
          <label key={v} className={`chipradio${kind === v ? ' on' : ''}`}><input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v!)} />{l}</label>
        ))}
      </fieldset>
      {kind === 'initials' ? (
        <fieldset className="swatches"><legend>Colour</legend>
          {COLORS.map(c => <label key={c} className={color === c ? 'on' : ''} style={{ background: c }}><input type="radio" name="color" value={c} checked={color === c} onChange={() => setColor(c)} /><span className="sr-only">{c}</span></label>)}
        </fieldset>
      ) : null}
      {kind === 'character' ? (
        <fieldset className="chargrid"><legend>Character</legend>
          {CHARACTERS.map(c => <label key={c} className={char === c ? 'on' : ''}><input type="radio" name="character" value={c} checked={char === c} onChange={() => setChar(c)} /><span aria-hidden="true">{c}</span><span className="sr-only">Character {c}</span></label>)}
        </fieldset>
      ) : null}
      {kind === 'photo' ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" onChange={e => pick(e.target.files?.[0])} aria-label="Choose a photo" />
          <input type="hidden" name="photo" value={photo} />
          <p className="hint-text" style={{ margin: 0 }}>JPG, PNG or WebP up to 1 MB. It is cropped square and shrunk to 256 px before saving. Only signed-in team members can see it.</p>
        </div>
      ) : null}
      {err ? <p className="formerr" role="alert">{err}</p> : null}
      <div><button className="btn btn-primary" type="submit" disabled={kind === 'photo' && !photo}>Save picture</button></div>
    </form>
  );
}
