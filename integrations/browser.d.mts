export interface MessageCase {
  id: string;
  source: string;
  host: string;
  direction: string;
  align?: string;
  isolate?: string;
  inline?: string;
  plain?: boolean;
  literal?: boolean;
  geometry?: boolean;
}

export function inspectMessage(root: Element, fixture: MessageCase): string[];
