-- Demo data for local development only. Never run this against production.

insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
   confirmation_token, recovery_token, email_change, email_change_token_new)
select
  '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated', 'authenticated',
  u.email, crypt('not-a-real-login', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}',
  jsonb_build_object('name', u.name, 'country', u.country), now(), now(), '', '', '', ''
from (values
  ('a0000000-0000-4000-8000-000000000001', 'pasang@sathi.test', 'Pasang Sherpa', 'NP'),
  ('a0000000-0000-4000-8000-000000000002', 'lena@sathi.test', 'Lena Vogel', 'DE'),
  ('a0000000-0000-4000-8000-000000000003', 'tom@sathi.test', 'Tom Hadley', 'GB'),
  ('a0000000-0000-4000-8000-000000000004', 'aiko@sathi.test', 'Aiko Mori', 'JP'),
  ('a0000000-0000-4000-8000-000000000005', 'sofia@sathi.test', 'Sofia Reyes', 'ES'),
  ('a0000000-0000-4000-8000-000000000006', 'anish@sathi.test', 'Anish Gurung', 'NP'),
  ('a0000000-0000-4000-8000-000000000007', 'maya@sathi.test', 'Maya Cohen', 'US'),
  ('a0000000-0000-4000-8000-000000000008', 'jules@sathi.test', 'Jules Martin', 'FR')
) as u(id, email, name, country);

update public.profiles set experience = 'seasoned',
  bio = 'Grew up in Khumjung. I have walked to base camp more times than I can count and still like it.'
  where id = 'a0000000-0000-4000-8000-000000000001';
update public.profiles set experience = 'some',
  bio = 'Three months in Asia. Did the Alps hut to hut last summer, first time above 4,000 m.'
  where id = 'a0000000-0000-4000-8000-000000000002';
update public.profiles set experience = 'seasoned',
  bio = 'Slow walker, early riser. I carry too much camera gear.'
  where id = 'a0000000-0000-4000-8000-000000000003';
update public.profiles set experience = 'first',
  bio = 'First trek ever. Working remotely from Kathmandu until spring.'
  where id = 'a0000000-0000-4000-8000-000000000004';
update public.profiles set experience = 'some',
  bio = 'Trail runner from Granada. Happy to go at any pace if the tea is good.'
  where id = 'a0000000-0000-4000-8000-000000000005';
update public.profiles set experience = 'seasoned',
  bio = 'Pokhara local. I organise weekend hikes around the valley.'
  where id = 'a0000000-0000-4000-8000-000000000006';
update public.profiles set experience = 'some',
  bio = 'Nurse on a career break. I always have blister plasters.'
  where id = 'a0000000-0000-4000-8000-000000000007';
update public.profiles set experience = 'first',
  bio = 'Travelling overland from Paris. Looking for people to split a guide with.'
  where id = 'a0000000-0000-4000-8000-000000000008';

insert into public.treks
  (id, host_id, title, region, start_point, start_date, end_date, flexible_dates, difficulty,
   max_altitude_m, capacity, approval_required, guide, budget_usd, cover_seed, description)
values
  ('ebc12day', 'a0000000-0000-4000-8000-000000000001', 'Everest Base Camp, 12 days, no rush',
   'everest', 'Lukla', current_date + 9, current_date + 20, false, 'hard', 5364, 6, true,
   'arranged', 950, 11,
   E'The classic route with two acclimatisation days, one in Namche and one in Dingboche. I guide this as my job, but this one is with friends and I am only asking people to share costs.\n\nDay 1 to 2: Lukla to Namche\nDay 3: rest day in Namche, walk up to the Everest View Hotel\nDay 4 to 6: Tengboche, Dingboche, rest day\nDay 7 to 8: Lobuche, Gorak Shep, base camp\nDay 9: Kala Patthar at sunrise, then down to Pheriche\nDay 10 to 12: back to Lukla\n\nBudget covers teahouses, food and permits. Flights to Lukla are extra.'),
  ('poonhill', 'a0000000-0000-4000-8000-000000000006', 'Poon Hill sunrise loop',
   'annapurna', 'Nayapul, Pokhara', current_date + 3, current_date + 6, false, 'easy', 3210, 8,
   false, 'none', 140, 23,
   E'Four easy days from Pokhara. Stone steps to Ulleri on day one are the only hard part. We get up at 4:30 for sunrise on Poon Hill, then walk through rhododendron forest to Ghandruk.\n\nGood first trek. Bring a warm layer for the morning.'),
  ('abc-share', 'a0000000-0000-4000-8000-000000000008', 'Annapurna Base Camp, looking to split a guide',
   'annapurna', 'Pokhara', current_date + 14, current_date + 22, true, 'moderate', 4130, 4, true,
   'sharing', 480, 37,
   E'I want to do ABC in about 9 days and would like 2 or 3 people to share a guide with. Dates can move a few days either way.\n\nI am not fast. I like long lunches.'),
  ('langtang', 'a0000000-0000-4000-8000-000000000003', 'Langtang Valley and Kyanjin Ri',
   'langtang', 'Syabrubesi', current_date + 6, current_date + 13, false, 'moderate', 4773, 5, true,
   'arranged', 420, 42,
   E'Eight days. Bus from Kathmandu to Syabrubesi, three days up the valley to Kyanjin Gompa, one day for Kyanjin Ri, then back down.\n\nGuide is booked. Two spots are taken by me and my partner.'),
  ('mardi', 'a0000000-0000-4000-8000-000000000005', 'Mardi Himal, fast and light',
   'annapurna', 'Kande, Pokhara', current_date + 11, current_date + 14, false, 'moderate', 4500, 4,
   true, 'sharing', 220, 58,
   E'Four days, long days. Kande to Forest Camp, High Camp, base camp viewpoint and back down to Siding.\n\nPlease only ask to join if you are comfortable with 7 to 8 hours of walking a day.'),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000004', 'Morning hike to Shivapuri peak',
   'kathmandu', 'Budhanilkantha gate', current_date + 2, current_date + 2, false, 'moderate', 2732,
   10, false, 'none', 15, 64,
   E'Day hike in Shivapuri National Park. We meet at the Budhanilkantha gate at 7:00, reach the top around 11:00 and are back in Thamel for a late lunch.\n\nPark entry is paid at the gate. Bring 2 litres of water.'),
  ('champadevi', 'a0000000-0000-4000-8000-000000000006', 'Champadevi ridge walk',
   'kathmandu', 'Pharping', current_date + 5, current_date + 5, false, 'easy', 2278, 12, false,
   'none', 10, 71,
   E'Half day ridge walk on the south rim of the valley. Clear mornings give you a view from Langtang to Gauri Shankar.'),
  ('manaslu', 'a0000000-0000-4000-8000-000000000002', 'Manaslu Circuit over Larkya La',
   'manaslu', 'Machha Khola', current_date + 24, current_date + 37, true, 'strenuous', 5106, 5,
   true, 'sharing', 1100, 86,
   E'Fourteen days around Manaslu. This is a restricted area, so the permit needs at least two trekkers and a licensed guide. That is the main reason I am looking for a group.\n\nI have done one high trek before. I would like people who are patient on the acclimatisation days.'),
  ('gokyo', 'a0000000-0000-4000-8000-000000000007', 'Gokyo Lakes and Gokyo Ri',
   'everest', 'Lukla', current_date + 18, current_date + 29, false, 'hard', 5357, 6, true,
   'undecided', 900, 93,
   E'A quieter way into the Everest region. Turquoise lakes, the Ngozumpa glacier and a view of four 8,000 m peaks from Gokyo Ri.\n\nHave not decided on a guide yet. Happy to talk about it in the group.'),
  ('mustang', 'a0000000-0000-4000-8000-000000000003', 'Lower Mustang: Jomsom to Muktinath',
   'mustang', 'Jomsom', current_date + 30, current_date + 34, true, 'easy', 3800, 6, true,
   'undecided', 350, 104,
   E'Five days in the rain shadow. Kagbeni, Muktinath temple, apple pie in Marpha. Dry, windy and very different from the rest of Nepal.');

insert into public.memberships (trek_id, user_id, status, note) values
  ('ebc12day', 'a0000000-0000-4000-8000-000000000002', 'going', ''),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000007', 'going', ''),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000003', 'going', ''),
  ('poonhill', 'a0000000-0000-4000-8000-000000000004', 'going', ''),
  ('poonhill', 'a0000000-0000-4000-8000-000000000008', 'going', ''),
  ('poonhill', 'a0000000-0000-4000-8000-000000000005', 'going', ''),
  ('abc-share', 'a0000000-0000-4000-8000-000000000004', 'going', ''),
  ('langtang', 'a0000000-0000-4000-8000-000000000007', 'going', ''),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000002', 'going', ''),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000008', 'going', ''),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000006', 'going', ''),
  ('champadevi', 'a0000000-0000-4000-8000-000000000004', 'going', ''),
  ('manaslu', 'a0000000-0000-4000-8000-000000000005', 'going', ''),
  ('gokyo', 'a0000000-0000-4000-8000-000000000001', 'going', '');

insert into public.messages (trek_id, user_id, channel, body, created_at) values
  ('ebc12day', 'a0000000-0000-4000-8000-000000000008', 'public',
   'Is a sleeping bag needed or do the teahouses have blankets?', now() - interval '2 days'),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000001', 'public',
   'Bring one rated to about -10 C. Blankets are there but it gets cold above Dingboche. You can rent one in Thamel.',
   now() - interval '2 days' + interval '40 minutes'),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000002', 'group',
   'Booked my Lukla flight from Ramechhap for the morning. Anyone want to share the jeep from Kathmandu?',
   now() - interval '1 day'),
  ('ebc12day', 'a0000000-0000-4000-8000-000000000007', 'group',
   'Yes please. I am staying near Thamel.', now() - interval '23 hours'),
  ('poonhill', 'a0000000-0000-4000-8000-000000000004', 'public',
   'Can I join only for the first two days?', now() - interval '5 hours'),
  ('shivapuri', 'a0000000-0000-4000-8000-000000000006', 'group',
   'I will bring sel roti for everyone.', now() - interval '3 hours');

update public.treks set route_key = 'ebc' where id = 'ebc12day';
update public.treks set route_key = 'poon-hill' where id = 'poonhill';
update public.treks set route_key = 'abc' where id = 'abc-share';
update public.treks set route_key = 'langtang' where id = 'langtang';
update public.treks set route_key = 'mardi' where id = 'mardi';
update public.treks set route_key = 'manaslu' where id = 'manaslu';
update public.treks set route_key = 'gokyo' where id = 'gokyo';

-- Feed demo posts
insert into public.posts (user_id, image_url, caption, trek_id, created_at) values
  ('a0000000-0000-4000-8000-000000000001', 'art:everest-3', 'Base camp this morning. Clear sky, no wind, tea was still warm when we got there.', 'ebc12day', now() - interval '3 hours'),
  ('a0000000-0000-4000-8000-000000000006', 'art:annapurna-2', 'Poon Hill at 5:40. Worth every one of the Ulleri steps.', 'poonhill', now() - interval '1 day'),
  ('a0000000-0000-4000-8000-000000000003', 'art:langtang-2', 'Kyanjin Ri from last season. Looking for two more for December.', 'langtang', now() - interval '2 days'),
  ('a0000000-0000-4000-8000-000000000002', 'art:manaslu-3', 'The bridge before Jagat. I did not look down.', null, now() - interval '4 days'),
  ('a0000000-0000-4000-8000-000000000007', 'art:everest-1', 'Gokyo. The colour is real.', 'gokyo', now() - interval '6 days');
insert into public.post_likes (post_id, user_id)
select p.id, u.id from public.posts p join public.profiles u on u.name in ('Lena Vogel','Tom Hadley','Aiko Mori','Sofia Reyes') and u.id <> p.user_id and (p.id + ascii(u.name)) % 3 <> 0;
insert into public.post_comments (post_id, user_id, body, created_at)
select p.id, 'a0000000-0000-4000-8000-000000000008', 'How cold was it at night?', p.created_at + interval '40 minutes' from public.posts p where p.image_url = 'art:everest-3';
insert into public.post_comments (post_id, user_id, body, created_at)
select p.id, 'a0000000-0000-4000-8000-000000000001', 'About -12 C in Gorak Shep. Bring the good sleeping bag.', p.created_at + interval '70 minutes' from public.posts p where p.image_url = 'art:everest-3';
