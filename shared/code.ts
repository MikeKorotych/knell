/** Party codes: letters and digits nobody mixes up, whether read aloud or typed on a Russian or Latin keyboard. */
export const ALPHABET = 'ABCEHKMPTX23456789', CODE = 5;
const TWIN: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', Р: 'P', Т: 'T', Х: 'X' };
/** reads a code typed by hand or a pasted link; '' when it cannot be one */
export function readCode(s: string): string {
  let t = /[?&]join=([^&#\s]+)/.exec(s)?.[1] ?? s; try { t = decodeURIComponent(t); } catch { /* typed by hand */ }
  t = [...t.toUpperCase().replace(/[\s-]/g, '')].map((c) => TWIN[c] ?? c).join('');
  return t.length === CODE && [...t].every((c) => ALPHABET.includes(c)) ? t : '';
}
export const newCode = (rnd = Math.random) => Array.from({ length: CODE }, () => ALPHABET[Math.floor(rnd() * ALPHABET.length)]).join('');
/** how many go down together in the open descent, how many fit in a party, and how big a squad may be in a private game */
export const TEAM = 3, PARTY = 8, SQUAD = 4;
/** what the page knows of a member. `below`: still in the dungeon; `gone`: no connection, the place is kept for a while */
export interface Member { id: number; name: string; cls: import('./defs').ClassId; level: number; me: boolean; lead: boolean; ready: boolean; squad: number; at: 'here' | 'below' | 'gone' }
/** `bots`: how many will really come to a private game, never more than there are free places; `grade`: how good they are */
export interface PartyMsg { t: 'party'; code: string; own: boolean; bots: number; grade: import('./defs').Grade; members: Member[] }
