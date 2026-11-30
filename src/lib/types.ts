export type Region =
  | 'everest'
  | 'annapurna'
  | 'langtang'
  | 'manaslu'
  | 'mustang'
  | 'kathmandu'
  | 'other';

export type Difficulty = 'easy' | 'moderate' | 'hard' | 'strenuous';
export type Experience = 'first' | 'some' | 'seasoned';
export type MemberStatus = 'going' | 'needs_reconfirm' | 'left' | 'removed' | 'completed' | 'no_show';
export type RequestStatus = 'waitlisted' | 'pending' | 'approved' | 'declined' | 'expired' | 'withdrawn';
/**
 * 'open' holds one place in the group for a guide who isn't chosen yet,
 * 'filled' means a guide is assigned, 'none' means the host chose no guide.
 */
export type GuideSlot = 'open' | 'none' | 'filled';
export type LicenceStatus = 'pending' | 'verified' | 'rejected';
export type GuideOfferStatus = 'open' | 'accepted' | 'declined' | 'withdrawn' | 'lapsed';

export type Profile = {
  id: string;
  name: string;
  country: string | null;
  bio: string;
  experience: Experience;
  avatar_url: string | null;
  is_staff: boolean;
  created_at: string;
};

/** A licensed guide, identified by licence number, with or without an account. */
export type Guide = {
  id: string;
  licence_number: string;
  name: string;
  gender: 'woman' | 'man' | 'other' | null;
  profile_id: string | null;
  licence_status: LicenceStatus;
  created_at: string;
};

/** The guide on one event. At most one per event. */
export type GuideAssignment = {
  event_id: string;
  guide_id: string;
  /** The whole guide fee for the trek, in US dollars. */
  rate_usd: number | null;
  attendance: 'completed' | 'no_show' | null;
  guide: Guide;
};

/** A proposal to fill an event's guide slot. 'invite' comes from the host, 'offer' from the guide. */
export type GuideOffer = {
  id: number;
  event_id: string;
  guide_id: string;
  direction: 'invite' | 'offer';
  rate_usd: number | null;
  status: GuideOfferStatus;
  created_at: string;
  guide: Guide;
  event?: { id: string; title: string; start_date: string; end_date: string; host_id: string; status: 'open' | 'cancelled' };
};

/** A place in the group. Created only when the host approves a Join Request. */
export type Membership = {
  user_id: string;
  status: MemberStatus;
  created_at: string;
  profile: Profile;
};

/** Someone asking to join. Only the person and the host can see it. */
export type JoinRequest = {
  id: number;
  user_id: string;
  status: RequestStatus;
  note: string;
  created_at: string;
  /** When a pending request runs out of time. */
  expires_at: string | null;
  profile: Profile;
};

export type Event = {
  id: string;
  host_id: string;
  title: string;
  region: Region;
  start_point: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;
  flexible_dates: boolean;
  difficulty: Difficulty;
  max_altitude_m: number | null;
  capacity: number | null;
  guide_slot: GuideSlot;
  budget_usd: number | null;
  description: string;
  cover_url: string | null;
  cover_seed: number;
  route_key: string | null;
  status: 'open' | 'cancelled';
  created_at: string;
  host: Profile;
  memberships: Membership[];
  join_requests: JoinRequest[];
  guide_assignment: GuideAssignment | null;
};

export type NewEvent = Pick<
  Event,
  | 'title'
  | 'region'
  | 'start_point'
  | 'start_date'
  | 'end_date'
  | 'flexible_dates'
  | 'difficulty'
  | 'max_altitude_m'
  | 'capacity'
  | 'guide_slot'
  | 'budget_usd'
  | 'description'
  | 'cover_url'
  | 'cover_seed'
  | 'route_key'
>;

export type Message = {
  id: number;
  user_id: string;
  body: string;
  created_at: string;
  profile?: Profile;
};

export type InboxRow = {
  kind: 'event' | 'dm';
  id: string;
  title: string;
  region: Region | null;
  cover_seed: number | null;
  cover_url: string | null;
  avatar_url: string | null;
  last_body: string | null;
  last_sender: string | null;
  last_at: string;
};
