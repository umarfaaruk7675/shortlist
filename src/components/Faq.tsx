import { Category } from '@/components/Category';

export function Faq({ items }: { items: [string, string][] }) {
  return (
    <div className="cats">
      {items.map(([q, a], i) => (
        <Category key={q} group="faq" title={q} defaultOpen={i === 0}><p className="muted">{a}</p></Category>
      ))}
    </div>
  );
}
