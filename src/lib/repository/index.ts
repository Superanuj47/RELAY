import { LocalRelayRepository } from './localRepository';
import { SupabaseRelayRepository } from './supabaseRepository';
import { RelayRepository } from './types';

let singleton: RelayRepository | null = null;

export function getRelayRepository(): RelayRepository {
  if (singleton) return singleton;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

  if (supabaseUrl && supabaseKey) {
    singleton = new SupabaseRelayRepository(supabaseUrl, supabaseKey);
  } else {
    singleton = new LocalRelayRepository();
  }
  return singleton;
}
