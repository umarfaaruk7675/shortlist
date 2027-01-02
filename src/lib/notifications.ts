import type { SupabaseClient } from '@supabase/supabase-js';

export interface Note { id: string; kind: string; title: string; body: string | null; href: string | null; created_at: string; read_at: string | null }

/** The user's latest notifications, newest first. Empty before migration 0022. */
export async function latestNotes(supabase: SupabaseClient, userId: string): Promise<Note[]> {
  const { data } = await supabase.from('notifications').select('id, kind, title, body, href, created_at, read_at')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(40).returns<Note[]>();
  return data ?? [];
}
