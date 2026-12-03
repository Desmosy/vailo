import { CitizenshipCard } from '@/components/CitizenshipCard';
import { Block, Prose } from '@/components/Prose';

// Verified = Staff checked the person's ID by hand. A badge for hosts, not a
// gate: anyone with an account can join and host. Passport checks for
// visitors and phone codes are still to come.
export default function Verify() {
  return (
    <Prose title="Get verified" intro="A Verified badge shows hosts that our team has checked your ID. You don't need it to join or host a trek.">
      <Block title="Nepali citizens">
        Send a photo of your citizenship card below. Our team checks it by hand, usually within 12 hours, then deletes the photo. We keep only who checked it, when, and the last 4 characters of the number.
      </Block>
      <CitizenshipCard />
      <Block title="Visitors">
        Passport checks are coming soon. Until then, a good profile and an emergency contact help hosts say yes.
      </Block>
    </Prose>
  );
}
