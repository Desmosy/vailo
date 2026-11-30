export type Region =
  | 'everest'
  | 'annapurna'
  | 'langtang'
  | 'manaslu'
  | 'mustang'
  | 'kathmandu'
  | 'other';

export type Difficulty = 'easy' | 'moderate' | 'hard' | 'strenuous';
export type Guide = 'arranged' | 'sharing' | 'none' | 'undecided';
export type Experience = 'first' | 'some' | 'seasoned';
export type MemberStatus = 'pending' | 'going' | 'declined';

export type Profile = {
  id: string;
  name: string;
  country: string | null;
  bio: string;
  experience: Experience;
  avatar_url: string | null;
  created_at: string;
};

export type Membership = {
  user_id: string;
  status: MemberStatus;
  note: string;
  created_at: string;
  profile: Profile;
};

export type Trek = {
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
  approval_required: boolean;
  guide: Guide;
  budget_usd: number | null;
  description: string;
  cover_url: string | null;
  cover_seed: number;
  route_key: string | null;
  status: 'open' | 'cancelled';
  created_at: string;
  host: Profile;
  memberships: Membership[];
};

export type NewTrek = Pick<
  Trek,
  | 'title'
  | 'region'
  | 'start_point'
  | 'start_date'
  | 'end_date'
  | 'flexible_dates'
  | 'difficulty'
  | 'max_altitude_m'
  | 'capacity'
  | 'approval_required'
  | 'guide'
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
  kind: 'trek' | 'dm';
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
