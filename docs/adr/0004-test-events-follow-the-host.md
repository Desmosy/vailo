# A Test Event is any Event hosted by a Test account, hidden at the database

Before the pilot, public lists showed sample treks hosted by team accounts. Real people could request to join them, and their requests went nowhere. The team already marks Test accounts in a private list that only staff functions read. So an Event counts as a test exactly when its Host is a Test account, with no separate flag on the Event. Hiding happens in the database (lists, trek pages, share links, Articles, joining), not just in the app's screens. Only Staff, Test accounts and the Event's existing members can see a Test Event, and only Staff and Test accounts can join one.

## Considered options

- **A test flag on each Event.** More flexible, since a real Host could run a test trek. But that adds a second thing to keep in step with the account list, and it invites using "test" to quietly hide real Events that look fake. Those should go through Removal or moderation instead.
- **Hide them in the app only.** Cheaper, but direct links, share redirects, old app versions and direct API calls would still show or join them.

## Consequences

- Marking or unmarking an account immediately hides or shows every Event it hosts, past and future. The data is kept for audit.
- Real people already in a Test Event keep their access. Their pending requests expire normally, and the team contacts them by hand.
- A stale link to a Test Event looks the same as a link to an Event that no longer exists, so it doesn't reveal that the Event is a test.
