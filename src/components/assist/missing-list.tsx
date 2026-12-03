import { Icon } from "../ui/icons";

/** AC-05.5: what an AI draft or summary could not fill in. Words + icon, not colour alone (B-07). */
export function MissingList({ items, title = "The draft could not fill in:" }: { items: string[]; title?: string }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-md bg-warn-soft px-3 py-2 text-sm">
      <p className="flex items-center gap-1.5 font-semibold text-warn">
        <Icon name="circle-alert" size={16} />
        {title}
      </p>
      <ul className="mt-1 list-disc pl-5">
        {items.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </div>
  );
}

/** Shown when LLM_MODE=fixture: the AI text is a prepared sample, not a live model response. */
export function SampleModeNote() {
  return <p className="text-[13px] text-muted-foreground">Prototype: AI assist returns a prepared sample response for the demo case.</p>;
}
