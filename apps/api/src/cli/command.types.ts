import type { DecisionCommand } from '../ownership/review.types.ts';

export interface RequestCommand {
  readonly action: 'info' | 'history' | DecisionCommand;
  readonly number: string;
}

export type Ask = (prompt: string) => Promise<string>;
