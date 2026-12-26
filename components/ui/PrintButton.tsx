'use client';

import { Button } from './Button';

export function PrintButton() {
  return (
    <Button className="print:hidden" onClick={() => window.print()}>
      Print or save as PDF
    </Button>
  );
}
