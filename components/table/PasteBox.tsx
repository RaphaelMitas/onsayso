'use client';

import type { ClipboardEvent } from 'react';
import { useState } from 'react';
import { readTable } from '@/convex/lib/table';
import { Button } from '../ui/Button';
import { TextArea } from '../ui/Fields';
import { Problem } from '../ui/Message';

const GHOST = ['Part\tPrice\tIn stock', 'Brake lever\t14.90\t36', 'Saddle\t22.50\t18'].join('\n');

type PasteBoxProps = { onRead: (text: string) => void; example?: string };

export function PasteBox({ onRead, example }: PasteBoxProps) {
  const [isTooLittle, setIsTooLittle] = useState(false);
  const paste = (event: ClipboardEvent) => {
    const text = event.clipboardData.getData('text');
    if (readTable(text).rows.length === 0) return setIsTooLittle(true);
    event.preventDefault();
    onRead(text);
  };

  return (
    <div className="grid justify-items-start gap-3">
      <TextArea
        label="Paste your cells here"
        hint="Open it in Excel or Google Sheets, select all, copy, and paste here."
        rows={6}
        placeholder={GHOST}
        style={{ tabSize: 28 }}
        onPaste={paste}
        autoFocus
        spellCheck={false}
      />
      <Problem>{isTooLittle ? 'Copy the headings and at least one row below them.' : null}</Problem>
      {example && (
        <Button look="quiet" onClick={() => onRead(example)}>
          No table at hand? Use a price list
        </Button>
      )}
    </div>
  );
}
