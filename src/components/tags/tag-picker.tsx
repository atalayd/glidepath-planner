"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { TagChip } from "@/components/tags/tag-chip";
import { Input } from "@/components/ui/input";
import { addItem } from "@/lib/db";
import type { Tag } from "@/lib/schemas";

/**
 * Toggleable tag chips + inline create. New tags get the next color slot
 * (1-5, cycling) — slots map to the validated chart palette.
 */
export function TagPicker({
  householdId,
  tags,
  selected,
  onChange,
}: {
  householdId: string;
  tags: Tag[];
  selected: string[];
  onChange: (tagIds: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((t) => t !== id) : [...selected, id]);

  const create = async () => {
    const name = draft.trim();
    if (!name || busy) return;
    const existing = tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!selected.includes(existing.id)) toggle(existing.id);
      setDraft("");
      return;
    }
    setBusy(true);
    try {
      await addItem(householdId, "tags", {
        name,
        colorSlot: (tags.length % 5) + 1,
      });
      setDraft("");
      // The new tag arrives via the live subscription; select it by name then.
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <TagChip
            key={tag.id}
            tag={tag}
            selected={selected.includes(tag.id)}
            onClick={() => toggle(tag.id)}
          />
        ))}
        {tags.length === 0 && (
          <span className="text-xs text-muted-foreground">
            No tags yet. Create one below, such as renovation, business or school.
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void create();
            }
          }}
          placeholder="New tag…"
          className="h-7 max-w-40 text-xs"
        />
        <button
          type="button"
          onClick={() => void create()}
          disabled={busy || !draft.trim()}
          className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
        >
          <Plus className="size-3" /> Add
        </button>
      </div>
    </div>
  );
}
