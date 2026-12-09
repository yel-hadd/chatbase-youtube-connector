// The sink interface: where formatted transcripts are written. Add a new destination by
// implementing Sink and choosing it in cli.ts (makeSink).
import type { Defaults } from '../config/schema.js';
import type { OwnedSource } from '../types.js';

/** Where formatted transcripts go: Chatbase (REST) or files on disk (export). */
export interface Sink {
  readonly kind: Defaults['sink'];
  /** Every source this connector owns, decoded from names or the export manifest. */
  list(): Promise<OwnedSource[]>;
  create(videoId: string, name: string, content: string, meta: SourceMeta): Promise<void>;
  update(existing: OwnedSource, name: string, content: string, meta: SourceMeta): Promise<void>;
  remove(existing: OwnedSource): Promise<void>;
  /** Bytes currently used by the agent's text sources, when the sink can tell. */
  textBytesUsed(): Promise<number | undefined>;
  /** Called once after all writes; lets a sink flush its own state (e.g. the export manifest). */
  finish(): Promise<void>;
}

export interface SourceMeta {
  title: string;
  hash: string;
  part: number;
  url: string;
}

/** The agent's storage plan limit was hit; stop creating, keep what is done. */
export class StorageLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageLimitError';
  }
}
