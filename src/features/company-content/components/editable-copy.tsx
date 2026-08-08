import type { ReactNode } from "react";

type CopyBlock =
  | {
      kind: "paragraph";
      text: string;
    }
  | {
      kind: "list";
      items: string[];
    };

const urlPattern = /(https?:\/\/[^\s]+)/g;

function getCopyBlocks(body: string): CopyBlock[] {
  return body
    .split(/\n\s*\n/g)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const isList = lines.length > 0 && lines.every((line) => line.startsWith("- "));

      if (isList) {
        return {
          kind: "list",
          items: lines.map((line) => line.replace(/^-\s+/, "")),
        };
      }

      return {
        kind: "paragraph",
        text: lines.join("\n"),
      };
    });
}

function renderInlineText(text: string): ReactNode[] {
  return text.split(urlPattern).map((part, index) => {
    if (part.match(urlPattern)) {
      return (
        <a key={`${part}-${index}`} href={part} rel="noreferrer" target="_blank">
          {part}
        </a>
      );
    }

    return part.split("\n").map((line, lineIndex, lines) => (
      <span key={`${line}-${index}-${lineIndex}`}>
        {line}
        {lineIndex < lines.length - 1 && <br />}
      </span>
    ));
  });
}

interface EditableCopyProps {
  body: string;
  paragraphClassName?: string;
  listClassName?: string;
  itemClassName?: string;
}

export function EditableCopy({
  body,
  paragraphClassName,
  listClassName,
  itemClassName,
}: EditableCopyProps) {
  const blocks = getCopyBlocks(body);

  return (
    <>
      {blocks.map((block, index) =>
        block.kind === "list" ? (
          <ul key={`list-${index}`} className={listClassName}>
            {block.items.map((item) => (
              <li key={item} className={itemClassName}>
                {renderInlineText(item)}
              </li>
            ))}
          </ul>
        ) : (
          <p key={`paragraph-${index}`} className={paragraphClassName}>
            {renderInlineText(block.text)}
          </p>
        ),
      )}
    </>
  );
}
