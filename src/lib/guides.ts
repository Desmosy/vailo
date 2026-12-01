import { PACE_RULES } from '@/lib/trekPlan';

// Guides: the longer explanations behind the short messages in the app.
// They ship with the app, so they open with no signal on the trail, and
// they are plain pages on the web at /guides/<slug>.

export type Guide = {
  slug: GuideSlug;
  title: string;
  /** One line for the list of guides. */
  summary: string;
  intro: string;
  blocks: { title: string; body: string }[];
};

export type GuideSlug = 'pace' | 'altitude' | 'changes' | 'route-pack' | 'teahouses' | 'porters';

const m = (n: number) => `${n.toLocaleString('en-US')} m`;

export const GUIDES: Guide[] = [
  {
    slug: 'pace',
    title: 'Trek Plans and pace',
    summary: 'How each day is worked out, and what Relaxed, Steady and Fast mean.',
    intro: 'A Trek Plan is where the group sleeps each night. Vailo works out each day from it, so everyone knows how hard the trek is before they join.',
    blocks: [
      {
        title: 'How the days are worked out',
        body: 'Each day’s distance, climb and descent come from the Route Pack’s map of the trail. Walking time is a rough guide: about 4 km an hour, plus an hour for every 400 m up and every 800 m down. Your group may be faster or slower; rests and photos are not included.',
      },
      {
        title: 'Relaxed, Steady and Fast',
        body: `Relaxed: no day over ${PACE_RULES.relaxedHours} hours and no big jumps in sleeping height. Fine for people new to trekking. Steady: some days up to ${PACE_RULES.steadyHours} hours. Best with some trekking behind you. Fast: a day over ${PACE_RULES.steadyHours} hours, or a night that climbs faster than the altitude advice. For experienced trekkers who know how they handle long days and height.`,
      },
      {
        title: 'Why the host can’t just call it easy',
        body: 'The pace is worked out by Vailo from the plan, not chosen by the host. A Fast plan asks for some experience by default. The host has to confirm they understand it, and everyone who asks to join has to confirm they have read the risky days.',
      },
      {
        title: 'Changing the plan',
        body: 'The host can change where the group sleeps, add or drop nights, or pick another way in. A harder plan, new dates or another way in is a big change: see “Changes to a trek”.',
      },
      {
        title: 'Your guide’s suggestions',
        body: 'The trek’s guide can suggest a different plan. The host sees it next to theirs and decides. Nothing changes unless the host accepts it.',
      },
    ],
  },
  {
    slug: 'altitude',
    title: 'Altitude',
    summary: 'Why Vailo warns about big jumps in sleeping height, and what to watch for.',
    intro: 'Altitude sickness can affect anyone, however fit or experienced. What matters most is how fast you go up, and especially how high you sleep.',
    blocks: [
      {
        title: 'The rule Vailo checks',
        body: `Above ${m(PACE_RULES.altitudeFloor)}, the common advice is to sleep no more than about ${m(PACE_RULES.maxGain)} higher than the night before. When a plan breaks that, the night is marked in red and the plan counts as Fast.`,
      },
      {
        title: 'Rest nights',
        body: 'Staying a second night at the same place before a big climb gives your body time to adjust. In the Trek Plan editor, “Add a night here first” does this for you.',
      },
      {
        title: 'Signs to watch for',
        body: 'Headache, nausea, loss of appetite, poor sleep and unusual tiredness. Tell your group. Do not go higher until they pass.',
      },
      {
        title: 'When to go down',
        body: 'If the signs get worse, or someone is confused, unsteady on their feet or breathless at rest, go down at once, even at night. Going down is the treatment. Do not let a group schedule push anyone higher than they feel well enough to go.',
      },
    ],
  },
  {
    slug: 'changes',
    title: 'Changes to a trek',
    summary: 'Big changes and small changes, and when you can drop out with no penalty.',
    intro: 'Plans change. Vailo sorts each change by how much it affects the people already going.',
    blocks: [
      {
        title: 'Big changes',
        body: 'New dates, another route or way in, a harder Trek Plan (faster pace, a new altitude warning, a higher top night or a longer longest day), women-only changing, a new guide at a higher fee, or a big rise in the rough cost. Everyone going is asked to reconfirm, and anyone who drops out because of it has no penalty.',
      },
      {
        title: 'Small changes',
        body: 'Everything else: the name, the meeting point, the description, an easier plan. Everyone going is told, and nothing else happens.',
      },
      {
        title: 'Making a trek longer or shorter',
        body: 'If a trek has a Trek Plan, its length changes in the plan, so every night has a place to sleep. Moving the start date keeps the plan as it is.',
      },
      {
        title: 'What gets cancelled',
        body: 'Beds and porters arranged through Vailo are cancelled when the dates change or the trek is cancelled, and beds also when the plan moves that night somewhere else. We ring the teahouse or porters if they had already said yes.',
      },
    ],
  },
  {
    slug: 'route-pack',
    title: 'The Route Pack',
    summary: 'The offline map, Today on the trail, check-ins, and what “Checked” means.',
    intro: 'The Route Pack is everything we know about one route: the trail, teahouses, permit checks, climbs and what to watch out for. It is a trial on selected treks.',
    blocks: [
      {
        title: 'Using it with no signal',
        body: 'Open the Route Pack once with signal and it is kept on your phone. In the Vailo phone app you can also save the map for offline use. Your GPS position works without signal.',
      },
      {
        title: 'Today',
        body: 'While the trek is on, Today shows the day’s walk, how far and how much climb is left to tonight’s stop, permit checks and hazards still ahead, and tonight’s teahouses.',
      },
      {
        title: 'Check-ins',
        body: '“I’m OK” tells your group and your emergency contact you are fine. You can add where you are; your emergency contact then sees the nearest place and a map link. Days without signal are normal on the trail.',
      },
      {
        title: 'Draft and Checked',
        body: 'A draft is written from OpenStreetMap and public sources. A pack is Checked once a licensed guide who works the route has reviewed it and we have rung its teahouses. After a season it may be out of date again, so ring ahead.',
      },
      {
        title: 'Ways in',
        body: 'Some routes have more than one way in, such as starting from Nayapul through Ghandruk instead of Jhinu Danda. The host picks one in the Trek Plan, and the map and days follow it.',
      },
    ],
  },
  {
    slug: 'teahouses',
    title: 'Beds at teahouses',
    summary: 'How asking for beds works, and who pays.',
    intro: 'In busy months, beds at the higher teahouses fill up. On treks with a Route Pack, the host can ask us to ring ahead.',
    blocks: [
      {
        title: 'How it works',
        body: 'The host picks a teahouse at one of the plan’s stops and how many beds. We ring the teahouse and mark what it says. The host is told, and the group sees it under that night.',
      },
      {
        title: 'Paying',
        body: 'Each person pays the teahouse when they get there. Nothing is paid through Vailo, and we never promise a price.',
      },
      {
        title: 'When to ask',
        body: 'Up to 5 days before the trek starts. After that, ring the teahouse yourself; the numbers are in the Route Pack.',
      },
      {
        title: 'Cancelling',
        body: 'The host can cancel a request. It is also cancelled when the plan moves that night to another stop, when the dates or route change, or when the trek is cancelled. If the teahouse had said yes, we ring to cancel.',
      },
    ],
  },
  {
    slug: 'porters',
    title: 'Porters',
    summary: 'Asking for porters, what they cost, and paying them fairly.',
    intro: 'Porters carry the group’s bags, so you walk with a day pack. On treks with a Route Pack, the host can ask us to find them.',
    blocks: [
      {
        title: 'How it works',
        body: 'The host asks for a number of porters for the trek’s dates, up to 5 days before the start. We find them and add each one’s name and phone number to the trek page.',
      },
      {
        title: 'What it costs',
        body: 'The Route Pack shows a guide price per porter per day, which usually covers their own food and bed. It is not a quote: agree the rate with them on the first morning. A tip of about a day’s pay is usual.',
      },
      {
        title: 'Weight',
        body: 'A porter carries up to about 20 kg. Two trekkers often share one porter, about 10 kg each.',
      },
      {
        title: 'Paying',
        body: 'The group pays each porter directly at the end. Nothing is paid through Vailo. Porters have no Vailo account, aren’t in the group chat and don’t take a place in the group.',
      },
    ],
  },
];

export const guide = (slug: string) => GUIDES.find((g) => g.slug === slug);
