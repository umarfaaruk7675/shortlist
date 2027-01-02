/// <reference types="chrome" />
import type { FormPacket } from '../../src/lib/extension';

export interface Sent { applicationId: string; ref: string; at: number }

export type ToBackground =
  | { type: 'open'; packet: FormPacket }
  | { type: 'packet' }
  | { type: 'sent'; ref: string }
  | { type: 'skip' }
  | { type: 'pending' }
  | { type: 'saved'; applicationId: string };
