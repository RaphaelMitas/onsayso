'use client';

import { useState } from 'react';
import { Button } from './Button';
import { CopyIcon, DoneIcon } from './icons';

const SHOWN_MS = 2000;

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), SHOWN_MS);
  };
  return (
    <Button onClick={() => void copy()} className="flex-none">
      {copied ? <DoneIcon className="size-4" /> : <CopyIcon className="size-4" />}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </Button>
  );
}

type CopyBlockProps = { text: string; label: string; isProse?: boolean };

export function CopyBlock({ text, label, isProse = false }: CopyBlockProps) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-line bg-side p-2 pl-3.5 max-sm:flex-col">
      <pre
        tabIndex={0}
        aria-label={label}
        className={`min-w-0 flex-1 self-center py-1 whitespace-pre-wrap wrap-anywhere max-sm:self-stretch ${isProse ? 'font-sans' : 'font-mono text-[13px] leading-5'}`}
      >
        {text}
      </pre>
      <CopyButton text={text} />
    </div>
  );
}
