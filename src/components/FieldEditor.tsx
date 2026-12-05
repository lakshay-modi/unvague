"use client";

import { mergeAttributes, Node, type JSONContent } from "@tiptap/core";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

/** Inline, read-only chip that carries the client's exact words inside the brief. */
export const ReceiptChip = Node.create({
  name: "receiptChip",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      quote: { default: "" },
      source: { default: "" },
      index: { default: 0 },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-receipt]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-receipt": "",
        class: "receipt-chip",
        contenteditable: "false",
        title: "The client’s exact words",
      }),
      node.attrs.source
        ? `“${node.attrs.quote}” · ${node.attrs.source}`
        : `“${node.attrs.quote}”`,
    ];
  },
  renderText() {
    return "";
  },
});

export interface ChipData {
  quote: string;
  source: string;
  /** Position in the field's original receipt list; defaults to array position. */
  index?: number;
}

function initialContent(value: string, chips: ChipData[]): JSONContent {
  const inline: JSONContent[] = [];
  if (value) inline.push({ type: "text", text: value });
  chips.forEach((c, index) => {
    if (inline.length) inline.push({ type: "text", text: " " });
    inline.push({
      type: "receiptChip",
      attrs: { quote: c.quote, source: c.source, index: c.index ?? index },
    });
  });
  return {
    type: "doc",
    content: [
      { type: "paragraph", content: inline.length ? inline : undefined },
    ],
  };
}

/**
 * A small TipTap editor for one brief field. The text is editable; receipt chips are atoms
 * the user can delete but not alter, so a quote can never be silently rewritten.
 */
export function FieldEditor({
  id,
  value,
  chips,
  onChange,
  label,
}: {
  id: string;
  value: string;
  chips: ChipData[];
  onChange: (text: string, keptChipIndexes: number[]) => void;
  label: string;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        bulletList: false,
        orderedList: false,
      }),
      Placeholder.configure({ placeholder: "To be confirmed" }),
      ReceiptChip,
    ],
    content: initialContent(value, chips),
    editorProps: {
      attributes: {
        id,
        "aria-label": label,
        class: "field-editor outline-none",
      },
    },
    onUpdate: ({ editor: e }) => {
      const kept: number[] = [];
      e.state.doc.descendants((n) => {
        if (n.type.name === "receiptChip") kept.push(Number(n.attrs.index));
      });
      onChange(
        e.getText({ blockSeparator: "\n" }).replace(/\s+/g, " ").trim(),
        kept,
      );
    },
  });
  return <EditorContent editor={editor} />;
}
