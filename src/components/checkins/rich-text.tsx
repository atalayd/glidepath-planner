import type { ReactElement } from "react";

/** Renders `**bold**` spans; everything else stays plain text, escaped by React. */
export function RichText({ text }: { text: string }): ReactElement {
  return (
    <>
      {text.split("**").map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold text-foreground">
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}
