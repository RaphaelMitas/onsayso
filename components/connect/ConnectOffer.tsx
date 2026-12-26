import { ButtonLink } from '../ui/Button';
import { Offer } from '../ui/Message';

export function ConnectOffer() {
  return (
    <Offer action={<ButtonLink href="/connect">Connect your AI app</ButtonLink>}>
      Claude, ChatGPT or another AI app can use these tools for you, with exactly your access. You set it up once.
    </Offer>
  );
}
