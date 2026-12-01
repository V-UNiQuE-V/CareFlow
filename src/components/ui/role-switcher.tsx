"use client";
import { useRef } from "react";
import { switchDemoUser } from "../case/mock/switch-user";

interface Option {
  id: string;
  name: string;
  roleLabel: string;
}

/** Demo-only identity switch (D-04). Cosmetic: every server action re-checks permissions. */
export function RoleSwitcher({ current, options }: { current: string; options: Option[] }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={switchDemoUser} className="flex items-center gap-2">
      <label htmlFor="uid" className="text-sm text-ink-muted">
        Viewing as
      </label>
      <select
        id="uid"
        name="uid"
        defaultValue={current}
        onChange={() => form.current?.requestSubmit()}
        className="h-10 rounded-[10px] border border-hairline bg-surface px-3 text-sm text-ink"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}, {o.roleLabel}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="h-10 rounded-[10px] border border-hairline px-3 text-sm">
          Switch
        </button>
      </noscript>
    </form>
  );
}
