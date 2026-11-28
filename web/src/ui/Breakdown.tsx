import { Page } from './kit';

export function TemplateBreakdown({ id }: { id: string }) {
  return <Page title="Template" back><p className="muted small">{id}</p></Page>;
}
