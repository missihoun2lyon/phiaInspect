/**
 * Équipe d'un dossier, lue et modifiée directement en ligne (réservé aux responsables par les règles d'accès).
 * Les responsables voient déjà tous les dossiers ; un inspecteur voit ceux qu'il a créés et ceux qu'on lui affecte.
 */
import { supabase } from './client';

export interface TeamMember {
  id: string;
  fullName: string;
  email: string;
  assigned: boolean;
}

export interface DossierTeam {
  /** Le dossier n'est pas encore en ligne (jamais synchronisé) */
  online: boolean;
  ownerName: string;
  inspectors: TeamMember[];
}

export async function loadTeam(inspectionId: string): Promise<DossierTeam> {
  const head = await supabase.from('inspections').select('owner_id').eq('id', inspectionId).is('deleted_at', null).maybeSingle();
  if (head.error) throw head.error;
  if (!head.data) return { online: false, ownerName: '', inspectors: [] };
  const ownerId = String(head.data.owner_id);
  const [people, members] = await Promise.all([
    supabase.from('profiles').select('id, full_name, email, role').order('full_name'),
    supabase.from('inspection_members').select('user_id').eq('inspection_id', inspectionId),
  ]);
  if (people.error) throw people.error;
  if (members.error) throw members.error;
  const assigned = new Set((members.data ?? []).map((m: { user_id: string }) => m.user_id));
  const list = (people.data ?? []) as { id: string; full_name: string; email: string; role: string }[];
  const owner = list.find((p) => p.id === ownerId);
  return {
    online: true,
    ownerName: owner ? owner.full_name || owner.email : '',
    inspectors: list
      .filter((p) => p.role === 'inspecteur' && p.id !== ownerId)
      .map((p) => ({ id: p.id, fullName: p.full_name, email: p.email, assigned: assigned.has(p.id) })),
  };
}

export async function setAssignment(inspectionId: string, userId: string, on: boolean): Promise<void> {
  const q = on
    ? supabase.from('inspection_members').insert({ inspection_id: inspectionId, user_id: userId })
    : supabase.from('inspection_members').delete().eq('inspection_id', inspectionId).eq('user_id', userId);
  const { error } = await q;
  if (error && !(on && error.code === '23505')) throw error; // déjà affecté : rien à faire
}
