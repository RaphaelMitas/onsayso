import { productName } from '@/lib/product';
import { Dialog } from '../ui/Dialog';

const steps = [
  'Tap Share in Safari. In newer versions it is behind the three dots.',
  'Tap “Add to Home Screen”.',
  `Open ${productName} from your home screen and sign in there.`,
  'Tap “Tell me on this device” again.',
];

export function HomeScreenDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title={`Put ${productName} on your home screen first`} onClose={onClose}>
      <p>An iPhone or iPad only shows messages from apps on the home screen. There is nothing to download.</p>
      <ol className="grid list-decimal gap-2 pl-5 marker:text-soft">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </Dialog>
  );
}
