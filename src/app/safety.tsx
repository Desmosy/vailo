import type { Metadata } from 'expo-router/server';
import { Block, Prose } from '@/components/Prose';

export function generateMetadata(): Metadata {
  return {
    title: 'Safety on Synoh',
    description: 'How Synoh helps groups stay safe: emergency contacts, check-ins, licensed guides and reconfirming before a trek.',
    alternates: { canonical: 'https://synoh.app/safety' },
  };
}

export default function Safety() {
  return (
    <Prose title="Staying safe" intro="You are meeting people you do not know and walking somewhere remote with them. A little care goes a long way.">
      <Block title="Get to know the group first">
        Read the host's profile and the other members'. Ask questions on the trek page. Talk in the group chat before you commit, and meet in a public place in Kathmandu or Pokhara before you leave if you can.
      </Block>
      <Block title="Tell someone your plan">
        Leave your route, dates and the names of the people you are walking with at your guesthouse or with someone at home. Agree on a day you will check in.
      </Block>
      <Block title="Take altitude seriously">
        Above 3,000 m, gain height slowly and build in rest days. Headache, nausea and unusual tiredness are warnings. If they get worse, go down. Do not let a group schedule push you higher than you feel well enough to go.
      </Block>
      <Block title="Check the rules for your route">
        Permit and guide requirements differ by region and they change. Check the current rules with the Nepal Tourism Board or a registered trekking agency before you set off. Make sure your travel insurance covers trekking at the altitude you are going to.
      </Block>
      <Block title="Money">
        Agree in the chat how costs will be split before you start. Do not send money to someone you have not met to hold a place in a group.
      </Block>
      <Block title="If something feels wrong">
        You can leave a group at any time. Use Report on a trek page to tell us about a listing or a person that worries you.
      </Block>
    </Prose>
  );
}
