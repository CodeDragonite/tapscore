import type { CurrencyCode } from '../domain';

export type DrinkFormat = 'pint' | 'half' | 'bottle' | 'can' | 'bucket' | 'shot' | 'glass';
export type LogSurface = 'orb' | 'notification' | 'manual';

export interface Preset {
  id: string;
  name: string; // drink / brand as the user calls it
  brandId: string | null; // brands_catalog id once matched on the server
  format: DrinkFormat;
  priceMinor: number;
  currency: CurrencyCode;
  venueName: string | null;
  isAlcoholFree: boolean;
  sortOrder: number;
}

export interface DrinkLog {
  id: string; // UUIDv7, client-generated
  presetId: string | null;
  name: string;
  format: DrinkFormat;
  isAlcoholFree: boolean;
  venueName: string | null;
  quantityConsumed: number;
  totalPaidMinor: number;
  currency: CurrencyCode;
  usdCents: number;
  roundSize: number;
  isPrivate: boolean;
  loggedAt: string; // ISO instant
  tz: string; // IANA zone captured at log time
  businessDay: string;
  weekKey: string;
  surface: LogSurface;
  latencyMs: number | null; // foreground -> tap, for the <3s hypothesis
  clientRev: number;
  deletedAt: string | null;
}
