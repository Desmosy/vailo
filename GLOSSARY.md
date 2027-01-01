# Synoh

A place to find people to trek with and a licensed guide to take you, starting with Nepal's main trekking regions.

## Events and groups

**Event**:
A planned group trek on fixed dates that people can ask to join. People using the app see it called a "trek".
_Avoid_: Trip, hike, outing

**Route**:
A well-known trekking path, such as Langtang Valley, with its stops, altitudes and permits. An Event may follow one.
_Avoid_: Trail, path, itinerary

**Region**:
The broad trekking area an Event is in, such as Everest or Langtang. It comes from the Route when there is one.
_Avoid_: Area, zone, location

**Starting point**:
Where an Event's walking starts, such as Lukla. It comes from the Route when there is one.
_Avoid_: Trailhead (too technical for someone starting out), start location

**Meeting point**:
Where and when an Event's group first gathers, such as a guesthouse in Thamel at 6:00 on day one. Only the group sees it, and changing it is not a Big change.
_Avoid_: Pickup, rendezvous, start location

**Poster**:
The picture that stands for an Event on Explore and on its page: a photo with the Event's name, region and dates set on it.
_Avoid_: Cover, thumbnail, banner

**Poster style**:
How an Event's Poster is laid out, chosen by the Host: the photo with the name over it, a colour block above the photo, the photo washed in a colour, or the photo in a frame. The Host can also pick the frame, block or wash colour and the text colour. Changing any of it is not a Big change.
_Avoid_: Theme, filter, template

**Host**:
The person who posted an Event and approves who joins it. The Host is also a member of the group.
_Avoid_: Organiser, owner, creator

**Group size**:
The most people an Event's group can hold, counting the Host and the Guide.
_Avoid_: Capacity, spots

**Minimum level**:
The lowest Experience level an Event's Host will accept.
_Avoid_: Requirement, entry level

**Review**:
One person's verdict on someone they shared an Event with, the Guide included: would trek with again or not, up to three tags, and optional words. Hidden until both sides have reviewed or 14 days pass.
_Avoid_: Rating, feedback, reference

**Removal**:
A Host taking someone out of the group before the Event starts, with a private reason for the team. It is not a Strike.
_Avoid_: Kick, ban, eject

**Big change**:
A change to an Event that alters what a member pays, where, when or who with: the dates, the route, attaching or removing the Guide once people have joined, raising the Guide's fee, turning women-only on or off, or raising the rough cost by more than 10%. Everyone in the group must Reconfirm.
_Avoid_: Major edit, material change

**Reconfirm**:
A member or the Guide saying they are still coming, asked after a Big change and 3 days before the start (or on approval, if that is closer than 3 days). A member has 24 hours to answer; after that their place is released with no Strike. Dropping out before reconfirming has no penalty; after reconfirming it counts as a no-show.
_Avoid_: RSVP, check in, confirm attendance

**Reply Pledge**:
A Host's explicit promise to Synoh, recorded by Staff, to approve or decline Join Requests within 24 hours during the pilot. Private, never shown to members, and breaking it brings no Strike. It does not change when a Join Request expires.
_Avoid_: Pilot host, response guarantee, SLA

**Join Request**:
A person's ask to join an Event, waiting on the Host. It is waitlisted, approved, declined, expired or withdrawn.
_Avoid_: Application, pending membership

**Member Invite**:
A Host's offer of a place to a named person who has a profile. The person is told and joins with one tap, with no Join Request, but every joining check still runs. Stored as `member_invites`.
_Avoid_: Add member, invite link (that is the women-only Event Invite)

**Waitlist**:
The Join Requests on an Event that arrived while its group was full.
_Avoid_: Queue, reserve list, standby

**Women-only Event**:
An Event hosted by a woman whose Memberships are open only to women. The Guide may be any gender unless the Event asks for a female Guide.
_Avoid_: Ladies' trek, female group

**Membership**:
A person's place in an Event's group, created when their Join Request is approved. It is what grants the group chat and counts toward Group size.
_Avoid_: Booking, RSVP, joining

## Guides

**Guide**:
A licensed trekking guide, identified by their licence number, who may or may not have an account. Each Event has at most one, and it may be the Host.
_Avoid_: Porter, assistant guide, leader, sherpa

**Guide slot**:
The one place in every Event's group held for a Guide. Filling it is optional.
_Avoid_: Guide spot, guide seat

**Guide Assignment**:
A Guide's place on one Event. It counts toward Group size and is marked completed or no-show, like a Membership, but never comes from a Join Request.
_Avoid_: Guide membership, guide booking

**Porter**:
A person hired to carry a group's loads on an Event. Not a Guide, never in the Guide slot, and not counted toward Group size.
_Avoid_: Sherpa, helper, assistant guide

**Guide Offer**:
A proposal to fill an Event's Guide slot: either a Host invites a Guide, or a Guide offers themselves. When the other side accepts, it becomes a Guide Assignment.
_Avoid_: Guide request, guide application, booking

**Strike**:
A recorded reliability failure against a person or a Guide: a no-show, leaving after reconfirming, or a Host cancelling within 7 days of the start after people joined. Three lead to a ban.
_Avoid_: Warning, penalty point, demerit

**Cancellation grace**:
The first 24 hours after a Host posts an Event. Cancelling inside it brings no Strike and is not shown on their profile.
_Avoid_: Cooling-off, undo window

**Penalty**:
What Strikes lead to: a warning, then a 30-day block on joining and hosting, then a ban. Staff can ban straight away for safety or fraud. Each penalty can be appealed once. Stored as `sanctions`.
_Avoid_: Punishment, suspension (except a Guide's suspended badge)

**Attendance**:
Whether each member and the Guide made it on an Event: completed or no-show, marked by the Host, or by the Guide once the Host's 7 days run out. Unmarked means unrecorded.
_Avoid_: Check-in (that is a safety record), turnout

**Synoh Meeting**:
A member's completed Attendance on an Event where they say they trekked with someone they first connected with through Synoh for that Event. At most one per member per Event; the Host and the Guide are never asked. It is what the pilot counts as success.
_Avoid_: Match, outing, meetup

## People

**Local**:
A person who says they are a Nepali citizen. Confirmed when they are Verified with a Nepali ID; unknown when they haven't said.
_Avoid_: Resident, Nepali user

**Visitor**:
Anyone who is not a Local.
_Avoid_: Foreigner, tourist, international user

**Company**:
A trekking company with a public page, run by one or more managers. It posts Events, lists the Guides it works with, offers them to Events, and answers Porter Requests. Staff check its registration and give it a tick; an unchecked Company can still do everything, and Staff can remove a bad one. No money moves through Synoh.

**Company Review**:
A verdict on a Company from someone who went on a trek it worked on (posted it, sent its Guide, or sent Porters): would use it again or not, up to three tags, and optional words. Same window as a Review, but it shows on the Company page at once, with the reviewer's first name. The Company's own managers and Guides can't write one; Staff can remove one.
_Avoid_: Company rating

**Manager Invite**:
How someone becomes a Company manager. A manager types their email; Synoh emails them a link that only the account with that email can accept, once, within 7 days. There is no shared manager link.
_Avoid_: Agency, operator, business account

**Company Guide**:
A Guide a Company works with, added by licence number. A Guide with an account confirms it; either side can end it. A Guide can be with several Companies and still freelance: an offer the Guide makes is freelance, an offer the Company makes is the Company's, and the Guide Assignment keeps whose it was.
_Avoid_: Employee, staff guide

**Company Event**:
An Event a Company posted. Its Host is still one named person, a manager or one of the Company's confirmed Guides, and the Event shows the Company's name.
_Avoid_: Package, tour

**Staff**:
A member of the Synoh team who reviews licences and ID, handles reports, Strikes and appeals, releases Medical Info, and watches how the app is doing.
_Avoid_: Admin, moderator, ops

**Test account**:
An account made by the team for trying the app, not a real person. Left out of every count and list Staff see unless they ask for it, as are Staff's own accounts.
_Avoid_: Seed user, fake account, dummy

**Claim link**:
How Staff hand a trek to an organiser they found elsewhere. Staff fill in the trek as a draft, which is not an Event, and send its link. The organiser signs in, checks or changes it, and posts it as its Host under the usual rules. The link works once, for 14 days or until the start date, whichever is first. Only Staff can see that Synoh set the trek up.
_Avoid_: Handover invite, transfer, ghost-hosting

**Test Event**:
An Event whose Host is a Test account. Nothing else makes an Event a test: a real person's Event that looks fake is handled by Removal or moderation, not by calling it a test. Only Staff, Test accounts and the Event's existing members can see it, and only Staff and Test accounts can join it.
_Avoid_: Sample trek, demo trek, fake event

**Activation**:
A new account's first real step within 7 days of signing up: hosting an Event, sending a Join Request that reaches the Host, or joining directly. Joining a Waitlist does not count.
_Avoid_: Active (that is about Last seen), conversion, onboarding

**Last seen**:
When a person last used the app while signed in. Only the person and Staff can see it.
_Avoid_: Last login, last online

**Active**:
Said of a person whose Last seen falls within a stated window, such as the last 7 days. Without a window it means nothing.
_Avoid_: Current user, online, engaged

**Experience level**:
New, Some or Seasoned, worked out from how many multi-day treks a person has done and the highest altitude they have reached.
_Avoid_: Fitness level, skill, rank

**Verified**:
Said of a person whose ID Staff have checked by hand. Shown as a badge for Hosts to weigh when they answer a Join Request. Being Verified is not needed to join, host or take part in the Feed.
_Avoid_: Approved, trusted, confirmed

**Follow**:
One person choosing to see another's Posts in their Following feed and hear when they host a new Event. One-way, with no approval needed.
_Avoid_: Friend, connect, subscribe

## Safety

**Emergency Contact**:
Someone outside the app whom a person names to be told their plan and to see their check-ins.
_Avoid_: Next of kin, ICE contact

**Check-in**:
A record that a person on an Event was OK at a moment, made by themselves or by the Host or Guide for the group.
_Avoid_: Ping, status update, heartbeat

**Medical Info**:
A person's private health notes, visible to an Event's Host and Guide only around the Event's dates.
_Avoid_: Health profile, medical record

## Feed

**Feed**:
One shared stream of Posts, newest first, readable by anyone signed in. It can be narrowed to the people you Follow.
_Avoid_: Timeline, wall, community

**Post**:
One photo with a caption, optionally tagged to an Event its author had a Membership or Guide Assignment on.
_Avoid_: Story, photo, update

**Story Card**:
A tall image of an upcoming Event, made for Instagram and Facebook Stories, carrying the Event's link. Members get one that says they are going; everyone else gets one inviting people to join.
_Avoid_: Poster, flyer, share image

**Placement**:
A link made by Staff for one source, campaign and creative, such as one Instagram post in one week. It points at a page in the app and never grants access to anything. Not the share link a member gets with a Story Card.
_Avoid_: Campaign link, UTM, ad

**Acquisition source**:
The one Placement or member referral credited with bringing in a new account, set once when they sign up and never changed. Unknown when nothing can be credited.
_Avoid_: Attribution, referrer, channel

## Route Packs

**Route Pack**:
Everything Synoh's team has written about one Route for groups walking it: a map that works offline, the Teahouses, permit checkpoints, climbs and descents, and what to watch out for. Being tried out on selected Events, not launched.
_Avoid_: Trek guide, route guide, premium map

**Teahouse**:
A place to sleep and eat on a Route, whether it calls itself a teahouse, lodge or guesthouse.
_Avoid_: Lodge, guesthouse, hotel

**Stay Request**:
A Host's ask for beds for their group at one Teahouse on one night. Staff phone the Teahouse and mark it confirmed or declined. Each person pays the Teahouse themselves.
_Avoid_: Booking, reservation

**Porter Request**:
A Host's ask for a number of Porters for an Event's dates. Companies answer it with Porter Offers and the Host picks one. Staff find Porters by phone for any request still open after 48 hours. The group pays the Porters directly.
_Avoid_: Porter booking, hire

**Porter Offer**:
A Company's answer to a Porter Request: how many Porters, who to call, and optionally a daily rate. The Host picks one, which closes the request. Porters are not listed by name.
_Avoid_: Porter quote, porter booking

**Custom route**:
The Host's own list of stops for one Event that follows no Route. It belongs to that Event only and is never reused or checked by Staff. Planned alongside Route Packs, not launched.
_Avoid_: User route, own route, itinerary

## Articles

**Route page**:
A lasting public page for one Route that has a published Article, at /treks/<slug>, written for people searching the web: the Route's facts, common questions, and its open Events, loaded when someone visits. Route pages, not single Events, go in the sitemap.
_Avoid_: Landing page, SEO page

**Article**:
A public piece of writing by the Synoh team, written for people searching the web, such as a Route's days and permits or how to choose a trek. One about a Route lists its open Events.
_Avoid_: Blog post, post (that is the Feed), guide (that is a person)
