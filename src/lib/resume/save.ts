import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Replace the user's default resume, whatever its label, or create one.
 *
 * The table allows one default per user AND one row per (user, label). An
 * upsert on (user, label) alone fails when the existing default carries a
 * different label (the unique "one default" index fires instead), so look the
 * default up first and update it in place.
 *
 * Runs with the caller's own client, so RLS is what keeps this to their rows.
 */
export async function saveDefaultResume(
  supabase: SupabaseClient,
  userId: string,
  fields: { parsed_text: string; parsed: Record<string, unknown>; label?: string }
): Promise<{ error: { message: string } | null }> {
  const { data: current, error: lookupErr } = await supabase
    .from('resumes').select('id, parsed_text, parsed').eq('user_id', userId).eq('is_default', true).maybeSingle();
  if (lookupErr) return { error: lookupErr };

  if (current) {
    // Same text: keep the saved builder draft and the original file. New text:
    // drop both, or the worker would send an employer the old resume.
    const same = current.parsed_text === fields.parsed_text;
    const { error } = await supabase
      .from('resumes')
      .update(
        same
          ? { parsed: { ...((current.parsed as Record<string, unknown> | null) ?? {}), ...fields.parsed } }
          : { parsed_text: fields.parsed_text, parsed: fields.parsed, storage_path: `inline:${userId}` }
      )
      .eq('id', current.id);
    return { error };
  }

  const { error } = await supabase.from('resumes').insert({
    user_id: userId,
    label: fields.label ?? 'Default',
    storage_path: `inline:${userId}`,
    parsed_text: fields.parsed_text,
    parsed: fields.parsed,
    is_default: true,
  });
  return { error };
}
