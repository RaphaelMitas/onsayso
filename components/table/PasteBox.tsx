'use client';

import { FileInput, FileInputDropzone, FileInputTrigger } from '@ui-sdk/react/file-input';
import { useState } from 'react';
import { readTable } from '@/convex/lib/table';
import { Button, buttonClass } from '../ui/Button';
import { TextArea } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { nameOfFile, textOf } from './readFile';

const MAX_FILE = 5_000_000;
const NOT_READ =
  'This file can’t be read here. Open it, select the cells with their headings, copy them and paste them here.';
const GHOST = ['Part\tPrice\tIn stock', 'Brake lever\t14.90\t36', 'Saddle\t22.50\t18'].join('\n');
const NOTHING = 'Copy the headings and at least one row below them.';

type PasteBoxProps = { onRead: (text: string, name: string) => void; example?: string };

export function PasteBox({ onRead, example }: PasteBoxProps) {
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const read = (text: string, name = '') => {
    if (readTable(text).rows.length > 0) return onRead(text, name);
    setTyped(text);
    setProblem(NOTHING);
  };
  const open = async (file: File) => {
    const text = await textOf(file).catch(() => null);
    if (text === null) setProblem(NOT_READ);
    else read(text, nameOfFile(file));
  };
  const change = (text: string) => {
    const isTyped = !text.includes('\t') && Math.abs(text.length - typed.length) <= 1;
    if (text && !isTyped) return read(text);
    setTyped(text);
    setProblem(null);
  };

  return (
    <FileInput
      value={[]}
      accept={['.xlsx', '.csv', '.tsv', '.txt']}
      maxSize={MAX_FILE}
      onValueChange={([file]) => file && void open(file)}
      onReject={() => setProblem(NOT_READ)}
    >
      <FileInputDropzone className="grid gap-3 rounded-lg outline-offset-8 data-dragging:outline-2 data-dragging:outline-accent">
        <TextArea
          label="Paste your cells here"
          hint="In Excel or Google Sheets, select the cells together with their headings and copy them."
          rows={6}
          placeholder={GHOST}
          style={{ tabSize: 28 }}
          value={typed}
          onValueChange={change}
          autoFocus
          spellCheck={false}
        />
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap items-center gap-2">
          <FileInputTrigger className={buttonClass()}>Choose an Excel or CSV file</FileInputTrigger>
          {example && (
            <Button look="quiet" onClick={() => read(example)}>
              No table at hand? Use a price list
            </Button>
          )}
        </div>
      </FileInputDropzone>
    </FileInput>
  );
}
