import { CitizenshipCard } from '@/components/CitizenshipCard';
import { Block, Prose } from '@/components/Prose';

// Phone codes and the ID provider for Visitors are still to come. Locals can
// already send their citizenship card for a check by hand.
export default function Verify() {
  return (
    <Prose
      title="Verify your phone and ID"
      intro="Everyone who joins or hosts a trek checks their phone number and ID once. It keeps groups safe and stops fake accounts.">
      <Block title="What you will need to do">
        Confirm your phone number with a code sent by WhatsApp or SMS. Then take a photo of your passport or Nepali citizenship card and a selfie.
      </Block>
      <Block title="What we keep">
        Only the fact that you are verified. We never store your passport. A Nepali citizenship card is checked by our team and deleted after the check; we keep who checked it, when, and the last 4 characters of the number.
      </Block>
      <Block title="What needs it">
        Asking to join a trek, hosting one, posting, commenting or liking in the feed, and sending direct messages. You can still browse, read the feed, save treks and ask questions on a trek page without it.
      </Block>
      <CitizenshipCard />
      <Block title="Not open yet">
        Phone codes, and passport checks for visitors, are coming soon. If you are a Nepali citizen, you can send your citizenship card above.
      </Block>
    </Prose>
  );
}
