import type { AtsProvider } from './ats/types';

/**
 * Seed board list.
 *
 * Neither Greenhouse, Lever nor Ashby publishes a directory of the companies
 * using them, so the set of boards has to be curated. This is the starting
 * list; `companies` in the database is the real source of truth once seeded,
 * and new boards get added there rather than here.
 */
export interface SeedBoard {
  provider: AtsProvider;
  slug: string;
  name: string;
}

export const SEED_BOARDS: SeedBoard[] = [
  // Greenhouse
  { provider: 'greenhouse', slug: 'stripe', name: 'Stripe' },
  { provider: 'greenhouse', slug: 'gitlab', name: 'GitLab' },
  { provider: 'greenhouse', slug: 'discord', name: 'Discord' },
  { provider: 'greenhouse', slug: 'databricks', name: 'Databricks' },
  { provider: 'greenhouse', slug: 'cloudflare', name: 'Cloudflare' },
  { provider: 'greenhouse', slug: 'datadog', name: 'Datadog' },
  { provider: 'greenhouse', slug: 'airbnb', name: 'Airbnb' },
  { provider: 'greenhouse', slug: 'dropbox', name: 'Dropbox' },
  { provider: 'greenhouse', slug: 'robinhood', name: 'Robinhood' },
  { provider: 'greenhouse', slug: 'instacart', name: 'Instacart' },
  { provider: 'greenhouse', slug: 'flexport', name: 'Flexport' },
  { provider: 'greenhouse', slug: 'samsara', name: 'Samsara' },

  // Lever
  { provider: 'lever', slug: 'palantir', name: 'Palantir' },
  { provider: 'lever', slug: 'netflix', name: 'Netflix' },
  { provider: 'lever', slug: 'spotify', name: 'Spotify' },
  { provider: 'lever', slug: 'plaid', name: 'Plaid' },
  { provider: 'lever', slug: 'brex', name: 'Brex' },
  { provider: 'lever', slug: 'ramp', name: 'Ramp' },

  // Ashby
  { provider: 'ashby', slug: 'linear', name: 'Linear' },
  { provider: 'ashby', slug: 'openai', name: 'OpenAI' },
  { provider: 'ashby', slug: 'ramp', name: 'Ramp' },
  { provider: 'ashby', slug: 'vanta', name: 'Vanta' },
  { provider: 'ashby', slug: 'deel', name: 'Deel' },
  { provider: 'ashby', slug: 'posthog', name: 'PostHog' },
];
