import { Facts } from '../ui/Facts';
import type { Check } from './answers';

function withCurrency({ facts, confirmLabel }: Check) {
  const price = /[€$£]\d[\d.,]*/.exec(confirmLabel)?.[0];
  const matches = facts.filter(({ value }) => value === price?.slice(1));
  return facts.map((fact) => (price && matches.length === 1 && matches[0] === fact ? { ...fact, value: price } : fact));
}

export function CheckDetails({ check }: { check: Check }) {
  return (
    <>
      <Facts facts={withCurrency(check)} />
      {check.why && (
        <p className="rounded-lg bg-fill px-3.5 py-2.5 wrap-anywhere">
          <span className="font-semibold">{check.agent} says:</span> “{check.why}”
        </p>
      )}
    </>
  );
}
