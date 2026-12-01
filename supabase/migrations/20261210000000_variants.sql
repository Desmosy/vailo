-- Slice 11, polish step 5a: Variants (another way along part of a Route).
--
-- A Variant's Stops and Teahouses are rows like the main way's, marked with
-- the Variant they belong to. Its trail, heights and suggested days are in
-- the pack file. An Event takes one way in; the `route-pack` function serves
-- the pack along that way, so the map, the Trek Plan and Today follow it.

alter table public.route_stops add column variant text check (variant is null or variant ~ '^[a-z0-9-]{2,40}$');

-- Null: the main way.
alter table public.events add column route_variant text check (route_variant is null or route_variant ~ '^[a-z0-9-]{2,40}$');

-- A new Route clears the way in along with the pack and the plan.
create or replace function public.route_pack_off_on_new_route() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.route_key is distinct from old.route_key then
    new.route_pack := false;
    new.route_variant := null;
    new.pace := null;
    new.plan_days := null;
    new.plan_reasons := null;
    new.plan_warnings := 0;
    new.plan_updated_at := null;
    delete from public.event_nights where event_id = new.id;
  end if;
  return new;
end;
$$;

-- The Trek Plan now also says which way in the group takes. Changing it is
-- a Big change: the route-pack function lists it with what got harder.
drop function public.save_trek_plan(text, uuid, jsonb, jsonb, text, jsonb, integer, jsonb, boolean);
create function public.save_trek_plan(
  p_event text,
  p_host uuid,
  p_nights jsonb,
  p_days jsonb,
  p_pace text,
  p_reasons jsonb,
  p_warnings integer,
  p_harder jsonb,
  p_raise_min_level boolean,
  p_variant text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  had_plan boolean;
  who text;
  summary text;
  new_end date;
  big jsonb := p_harder;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> p_host then raise exception 'Only the host can change the Trek Plan'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started, so its plan can''t change.'; end if;
  if jsonb_array_length(p_nights) not between 1 and 30 then
    raise exception 'A Trek Plan has between 1 and 30 nights.';
  end if;
  -- More or fewer nights moves the end date.
  new_end := e.start_date + jsonb_array_length(p_nights);

  had_plan := e.plan_updated_at is not null;

  delete from event_nights where event_id = p_event;
  insert into event_nights (event_id, night, stop_id, stop_name, stop_ele)
  select p_event, (n ->> 'night')::smallint, n ->> 'stop_id', n ->> 'stop_name', (n ->> 'stop_ele')::int
  from jsonb_array_elements(p_nights) n;

  update events set
    end_date = new_end,
    route_variant = p_variant,
    pace = p_pace,
    plan_days = p_days,
    plan_reasons = p_reasons,
    plan_warnings = p_warnings,
    plan_updated_at = now(),
    plan_acknowledged_at = case when p_pace = 'fast' or p_warnings > 0 then now() end,
    -- A Fast plan asks for some experience, unless the Host knowingly keeps it open.
    min_level = case when p_pace = 'fast' and p_raise_min_level and min_level = 'new' then 'some' else min_level end
  where id = p_event;

  if had_plan and has_joiners(p_event) then
    who := first_name(p_host);
    if new_end <> e.end_date then
      big := jsonb_build_array('the dates moved to ' || day_range(e.start_date, new_end)) || big;
    end if;
    if jsonb_array_length(big) > 0 then
      summary := who || ' changed the Trek Plan: '
        || (select string_agg(x, ', ') from jsonb_array_elements_text(big) x) || '.';
      perform apply_big_change(p_event, summary);
      return jsonb_build_object('kind', 'big', 'summary', summary);
    end if;
    perform notify_group(p_event, 'small_change', e.title || ' was updated',
      who || ' changed where the group sleeps. Have a look at the Trek Plan.', p_host);
    return jsonb_build_object('kind', 'small');
  end if;
  return jsonb_build_object('kind', 'none');
end;
$$;

revoke execute on function public.save_trek_plan(text, uuid, jsonb, jsonb, text, jsonb, integer, jsonb, boolean, text) from public, anon, authenticated;
grant execute on function public.save_trek_plan(text, uuid, jsonb, jsonb, text, jsonb, integer, jsonb, boolean, text) to service_role;

-- Annapurna Base Camp from Nayapul through Ghandruk, from OpenStreetMap
-- (downloaded 1 Dec 2026). Kilometres are along the Variant from Nayapul.
insert into public.route_stops (route_key, id, name, lng, lat, ele, km, variant) values
  ('abc', 'nayapul', 'Nayapul', 83.76791, 28.29814, 1030, 0.0, 'ghandruk'),
  ('abc', 'birethanti', 'Birethanti', 83.77482, 28.3095, 1030, 1.7, 'ghandruk'),
  ('abc', 'syauli', 'Syauli Bazar', 83.802, 28.33986, 1160, 6.4, 'ghandruk'),
  ('abc', 'kimche', 'Kimche', 83.80473, 28.3563, 1640, 8.7, 'ghandruk'),
  ('abc', 'ghandruk', 'Ghandruk', 83.80779, 28.37686, 2030, 11.9, 'ghandruk'),
  ('abc', 'komrong', 'Komrong Danda', 83.79759, 28.3958, 2210, 15.3, 'ghandruk'),
  ('abc', 'kimrong', 'Kimrong Khola', 83.79469, 28.40569, 1810, 17.6, 'ghandruk');

insert into public.teahouses (id, route_key, stop_id, name, lng, lat, km, phone, osm) values
  ('n987557019', 'abc', 'ghandruk', 'Sunrise Guesthouse', 83.80788, 28.37571, 11.6, null, 'node/987557019'),
  ('n987557021', 'abc', 'ghandruk', 'Peaceful Lodge', 83.808, 28.37552, 11.6, null, 'node/987557021'),
  ('n987557041', 'abc', 'ghandruk', 'Manisha Hotel', 83.8083, 28.37529, 11.6, '9846603848', 'node/987557041'),
  ('n1383001005', 'abc', 'ghandruk', 'Everest Homestay', 83.80847, 28.3755, 11.6, '9846269085', 'node/1383001005'),
  ('n1383015212', 'abc', 'kimche', 'Bikash Guest House', 83.80482, 28.35649, 8.7, null, 'node/1383015212'),
  ('n1383019293', 'abc', 'syauli', 'Green Valley Lodge and Restaurant', 83.8021, 28.34, 6.4, null, 'node/1383019293'),
  ('n1383023282', 'abc', 'syauli', 'Anjuli Hotel & Restaurant', 83.79772, 28.33169, 5.3, '9840245238', 'node/1383023282'),
  ('n2291204205', 'abc', 'kimche', 'Kimche Guest House and Restaurant', 83.80466, 28.35591, 8.7, '9746022295, 9846207491', 'node/2291204205'),
  ('n2291204207', 'abc', 'kimrong', 'Kimrong View', 83.79557, 28.40605, 17.7, '+977 9746024466;+977 9846572945', 'node/2291204207'),
  ('n2291204208', 'abc', 'syauli', 'Kliu Guest House and Restaurant', 83.80289, 28.34476, 7.1, null, 'node/2291204208'),
  ('n2291204212', 'abc', 'syauli', 'Namaste Guest House and Restaurant', 83.80341, 28.34468, 7.1, '9746015432,9816638809,9844640663', 'node/2291204212'),
  ('n2291204215', 'abc', 'syauli', 'Shining River Guest House and Restaurant', 83.80413, 28.34547, 7.2, '9806553538', 'node/2291204215'),
  ('n2291204217', 'abc', 'kimche', 'Srijana Guest House', 83.80459, 28.3525, 8.3, null, 'node/2291204217'),
  ('n4231245589', 'abc', 'ghandruk', 'Gurung Cottage', 83.80789, 28.37639, 11.7, '9856025222,9846059729', 'node/4231245589'),
  ('n4255733388', 'abc', 'ghandruk', 'Milan hotel', 83.80823, 28.37584, 11.6, null, 'node/4255733388'),
  ('n4255735209', 'abc', 'ghandruk', 'Meshram Guest House', 83.80865, 28.37635, 11.7, '9817110881', 'node/4255735209'),
  ('n4255735220', 'abc', 'ghandruk', 'Heaven View Guest House', 83.8087, 28.37716, 12.0, '9846291871,9814192597,9846324823', 'node/4255735220'),
  ('n4255735231', 'abc', 'ghandruk', 'Hotel Ashish Aama', 83.80866, 28.37737, 12.0, '9746028013', 'node/4255735231'),
  ('n4255735244', 'abc', 'ghandruk', 'Muna Guest House', 83.80892, 28.37718, 12.0, null, 'node/4255735244'),
  ('n4256151744', 'abc', 'ghandruk', 'Shangri-La Guest House Restaurant', 83.80406, 28.38132, 12.7, '9856019400,9846519191, 9746028010', 'node/4256151744'),
  ('n4256151751', 'abc', 'ghandruk', 'Bishwa Guest House', 83.80472, 28.38086, 12.6, '9867284443,9824128570', 'node/4256151751'),
  ('n4261922589', 'abc', 'ghandruk', 'Hotel Buddha', 83.80957, 28.37571, 11.6, '9846564253,9846398165', 'node/4261922589'),
  ('n4261924704', 'abc', 'ghandruk', 'Kushal guest house', 83.80986, 28.37593, 11.6, null, 'node/4261924704'),
  ('n4261926942', 'abc', 'ghandruk', 'Namaste Guest House', 83.80918, 28.37261, 11.3, null, 'node/4261926942'),
  ('n4701702089', 'abc', 'kimche', 'Hotel Green Peace Guest House and Restaurant', 83.80455, 28.35972, 9.2, '+977 9806594335;+977 9806559187', 'node/4701702089'),
  ('n4744479125', 'abc', 'ghandruk', 'सिमोन गेष्ट हाउस', 83.80699, 28.37696, 11.8, '+977 9846115986', 'node/4744479125'),
  ('n4793502624', 'abc', 'ghandruk', 'Dil Kumari Home Stay', 83.80714, 28.3768, 11.8, '9840010638', 'node/4793502624'),
  ('n4795961223', 'abc', 'kimche', 'Binishka Guest House and Restaurant', 83.80498, 28.35896, 9.1, '9805800113,9815172777,9846216973', 'node/4795961223'),
  ('n4795961224', 'abc', 'kimche', 'Popular Guest House and Restaurant', 83.80505, 28.35901, 9.1, '9806116159', 'node/4795961224'),
  ('n4795961521', 'abc', 'kimche', 'Hotel Kasturi', 83.80477, 28.35945, 9.1, '9846142751,9846336850', 'node/4795961521'),
  ('n6904831244', 'abc', 'ghandruk', 'Roshni Home Stay', 83.80809, 28.37493, 11.5, '+977 9867864053', 'node/6904831244'),
  ('n6904863195', 'abc', 'ghandruk', 'Tamu Home Stay', 83.80625, 28.37734, 11.8, '+977 9846219411;+977 9805811608', 'node/6904863195'),
  ('n6908169388', 'abc', 'kimrong', 'Hill-Top Guest House and Restaurant', 83.80291, 28.41181, 19.4, '9846303436', 'node/6908169388'),
  ('n6908516426', 'abc', 'komrong', 'Komrong Guest House', 83.79774, 28.39584, 15.3, '+977 9806157136;+977 980636533;+977 9846268439;+977 9846397577;+977 61 696887', 'node/6908516426'),
  ('n6908516427', 'abc', 'komrong', 'Annapurna View Lodge and Restuarant', 83.79742, 28.39589, 15.3, '9846031877, 9746075239', 'node/6908516427'),
  ('n6908516460', 'abc', 'komrong', 'Four Season Lodge and Restaurant', 83.79791, 28.39457, 15.1, '9846381576,9846232637', 'node/6908516460'),
  ('n6908516464', 'abc', 'komrong', 'Khullung Restaurant', 83.79923, 28.38929, 14.4, null, 'node/6908516464'),
  ('n6911166107', 'abc', 'ghandruk', 'Lama Heritage Resort', 83.80487, 28.38134, 12.7, '9843727444', 'node/6911166107'),
  ('n6956729116', 'abc', 'syauli', 'Hotel Prashant & Nice Wind Restaurant', 83.7977, 28.33276, 5.4, '+977 9846551669;+977 9805122355', 'node/6956729116'),
  ('n6957319772', 'abc', 'ghandruk', 'Pratikshya Home Stay', 83.8094, 28.37547, 11.6, '9846384210', 'node/6957319772'),
  ('n6957331488', 'abc', 'ghandruk', 'Esika Local Home Stay', 83.80623, 28.37807, 12.2, null, 'node/6957331488'),
  ('n6957331504', 'abc', 'ghandruk', 'Ghandruk Eco Village', 83.80721, 28.37636, 11.8, null, 'node/6957331504'),
  ('n6957331505', 'abc', 'ghandruk', 'Annapurna Guesthouse Restaurant And Bar', 83.80758, 28.37674, 11.9, null, 'node/6957331505'),
  ('n6957331507', 'abc', 'ghandruk', 'Breeze Guesthouse&Restaurant', 83.80774, 28.37638, 11.7, '9846210615', 'node/6957331507'),
  ('n6957331521', 'abc', 'ghandruk', 'Hotel Trekkers Inn And Restaurant', 83.80793, 28.37522, 11.6, '+977 9846532225;+977 9817112208', 'node/6957331521'),
  ('n6957331542', 'abc', 'ghandruk', 'Hotel Mountain View and Restaurant', 83.80874, 28.37566, 11.6, '9856035967,9804157973', 'node/6957331542'),
  ('n6957331553', 'abc', 'ghandruk', 'Hotel Robin and Restaurant', 83.80864, 28.37676, 11.9, '9846294664,9819125942', 'node/6957331553'),
  ('n6957331594', 'abc', 'ghandruk', 'Hotel Hungry Eye', 83.80837, 28.37783, 12.1, '9846573736', 'node/6957331594'),
  ('n6957331599', 'abc', 'ghandruk', 'Hotel Kailash and Restaurant', 83.8091, 28.37792, 12.1, null, 'node/6957331599'),
  ('n6957347243', 'abc', 'kimche', 'Macchapucchre View Top Guest House & Restaurant', 83.80509, 28.35828, 9.0, null, 'node/6957347243'),
  ('n6957462176', 'abc', 'ghandruk', 'Anjali and Binisha Home Stay', 83.80731, 28.37827, 12.2, '9827182329', 'node/6957462176'),
  ('n6957462178', 'abc', 'ghandruk', 'Karan arjun Homestay and Restaurant', 83.80665, 28.37979, 12.4, '9846355779,9804194764', 'node/6957462178'),
  ('n6957462179', 'abc', 'ghandruk', 'Ghandruk Guest House and Restaurant', 83.80561, 28.37754, 11.8, '+977 9846051237;+977 9846201893', 'node/6957462179'),
  ('n6957498485', 'abc', 'ghandruk', 'Snowland Traditional Lodge and Restaurant', 83.80528, 28.3789, 12.4, '9846707969', 'node/6957498485'),
  ('n6957498486', 'abc', 'ghandruk', 'Foo Guest House', 83.80567, 28.37945, 12.4, null, 'node/6957498486'),
  ('n6957498545', 'abc', 'komrong', 'Sunrise Lodge and Hotel', 83.79896, 28.39192, 14.7, null, 'node/6957498545'),
  ('n6978890702', 'abc', 'syauli', 'Himchuli Hotel Lodge and Restaurant Lunch Center', 83.79775, 28.33138, 5.3, null, 'node/6978890702'),
  ('n6978890708', 'abc', 'syauli', 'Rupen restaurant and Lodge', 83.79774, 28.33156, 5.3, '9867767703,9805203604', 'node/6978890708'),
  ('n6978890744', 'abc', 'syauli', 'River Side Guest House', 83.80185, 28.33969, 6.3, '9824197955,9846217267,9846853745', 'node/6978890744'),
  ('n10286245809', 'abc', 'ghandruk', 'Sandesh hotel', 83.80949, 28.37744, 12.1, '984-6176851', 'node/10286245809'),
  ('n10286270709', 'abc', 'ghandruk', 'Mahendra Guest House', 83.80951, 28.37801, 12.1, '984-6651086', 'node/10286270709'),
  ('n10286283510', 'abc', 'ghandruk', 'Shikshya Homestay', 83.80938, 28.37774, 12.1, '9845112293', 'node/10286283510'),
  ('n10286288109', 'abc', 'ghandruk', 'blue poppy lodge & restaurant', 83.80935, 28.37722, 12.0, '984-6303793', 'node/10286288109'),
  ('n13265313001', 'abc', 'kimrong', 'Kimrong Viewpoint Guest House', 83.79707, 28.40761, 18.1, '984-6572945', 'node/13265313001'),
  ('n13283180701', 'abc', 'ghandruk', 'Hotel trekkers Sanctuary Ghandruk', 83.80691, 28.3776, 12.0, '+977 984-6746854', 'node/13283180701'),
  ('n13410682701', 'abc', 'ghandruk', 'Excellent View Hotel & Restaurant', 83.80508, 28.38021, 12.5, '9846941927', 'node/13410682701'),
  ('n14023573902', 'abc', 'ghandruk', 'Hotel Gurkhas Villa', 83.8073, 28.37674, 11.8, '09779846185956', 'node/14023573902'),
  ('w219995201', 'abc', 'ghandruk', 'Ghandruk Guest House and Restaurant', 83.80549, 28.37763, 11.8, '9846051237, 9846201893', 'way/219995201'),
  ('w219995205', 'abc', 'ghandruk', 'Hill Top Lodge', 83.80514, 28.37807, 12.3, '9846212369, 9846399489', 'way/219995205'),
  ('w219995213', 'abc', 'syauli', 'Honest Lodge and Restaurant', 83.80317, 28.34285, 6.8, null, 'way/219995213'),
  ('w219995220', 'abc', 'ghandruk', 'Hotel Lali Gurans Restaurant', 83.80978, 28.37324, 11.2, null, 'way/219995220'),
  ('w219995224', 'abc', 'kimrong', 'Hotel River Side and Restaurant', 83.79446, 28.40519, 17.5, '9746064046', 'way/219995224'),
  ('w219995225', 'abc', 'ghandruk', 'Hotel Sherpa', 83.80987, 28.37333, 11.2, null, 'way/219995225'),
  ('w219995235', 'abc', 'kimrong', 'Kimrong Guest House', 83.79558, 28.40584, 17.7, '9746045681, 9846257703, 9846434573', 'way/219995235'),
  ('w219995241', 'abc', 'komrong', 'Machhapuchhre Guest House', 83.7975, 28.39582, 15.3, '9846304635', 'way/219995241'),
  ('w219995259', 'abc', 'ghandruk', 'Shakti Guest-House', 83.80944, 28.37323, 11.3, '9806591747', 'way/219995259'),
  ('w219995263', 'abc', 'ghandruk', 'Snowland Lodge and Restaurant', 83.80529, 28.37891, 12.4, '9846209264', 'way/219995263'),
  ('w219995264', 'abc', 'komrong', 'Sun Rise Lodge and Restaurant', 83.79896, 28.39194, 14.7, null, 'way/219995264'),
  ('w219995265', 'abc', 'syauli', 'Super View Lodge', 83.80464, 28.34638, 7.4, '+977 9746042872;+977 9846296879;+977 9819133723+977 9806715735', 'way/219995265'),
  ('w345072990', 'abc', 'ghandruk', 'Annapurna Guesthouse', 83.80759, 28.3768, 11.9, null, 'way/345072990'),
  ('w345073015', 'abc', 'ghandruk', 'Hotel Old Village Inn', 83.80772, 28.37574, 11.7, null, 'way/345073015'),
  ('w426264863', 'abc', 'ghandruk', 'Sakura Hotel', 83.80834, 28.37504, 11.5, '9860587928,9817149878,9746015323', 'way/426264863'),
  ('w426939032', 'abc', 'ghandruk', 'Unique Guest House', 83.80959, 28.37318, 11.2, '9846277707', 'way/426939032'),
  ('w689050030', 'abc', 'ghandruk', 'Ghandruk Village Eco Lodge', 83.80713, 28.37616, 11.7, null, 'way/689050030'),
  ('n987397965', 'abc', 'birethanti', 'Hotel Sunrise', 83.77514, 28.3097, 1.7, '06150251', 'node/987397965'),
  ('n987397966', 'abc', 'birethanti', 'Evergreen Lodge', 83.7736, 28.31044, 1.7, '98180198201', 'node/987397966'),
  ('n2291204199', 'abc', 'nayapul', 'Fast Food Lodge and Restaurant', 83.76936, 28.29983, 0.2, null, 'node/2291204199'),
  ('n2291204201', 'abc', 'syauli', 'Green View Lodge and Restaurant', 83.79206, 28.32397, 4.2, null, 'node/2291204201'),
  ('n2291204203', 'abc', 'birethanti', 'Hotel Everest Lodge and Restaurant', 83.77533, 28.30907, 1.6, null, 'node/2291204203'),
  ('n2291204204', 'abc', 'birethanti', 'Hotel Mountain Lodge and Restaurant', 83.77504, 28.30873, 1.6, '9805203004', 'node/2291204204'),
  ('n2291204210', 'abc', 'birethanti', 'Moonlight Hotel', 83.7752, 28.30881, 1.6, '+977 61 502052;+977 9808577336;+977 9808577335', 'node/2291204210'),
  ('n2291204213', 'abc', 'birethanti', 'New River View Lodge and Restaurant', 83.77528, 28.30972, 1.8, '061582048', 'node/2291204213'),
  ('n2291204214', 'abc', 'birethanti', 'Riverside Lodge and Restaurant', 83.77498, 28.30959, 1.7, null, 'node/2291204214'),
  ('n2291204219', 'abc', 'birethanti', 'The Lakshmi Lodge', 83.77538, 28.30972, 1.8, null, 'node/2291204219'),
  ('n6968338347', 'abc', 'birethanti', 'Fistail Guest House & Restaurant', 83.77553, 28.3091, 1.6, '9746134424', 'node/6968338347'),
  ('n6968340320', 'abc', 'nayapul', 'Prisha Hotel & Restaurant', 83.76769, 28.29648, 0.0, '061-502010', 'node/6968340320'),
  ('n6968340321', 'abc', 'nayapul', 'Praniti Restaurant', 83.76765, 28.29634, 0.0, '061-5020207', 'node/6968340321'),
  ('n6968340322', 'abc', 'nayapul', 'Buddha Restaurant & Guest House', 83.7676, 28.2963, 0.0, '9806527480,9846363156', 'node/6968340322'),
  ('n6968340323', 'abc', 'nayapul', 'Krishna Hotel & Resturant', 83.76755, 28.29621, 0.0, null, 'node/6968340323'),
  ('n6968340324', 'abc', 'nayapul', 'Sirmor Hotel & Resturant', 83.76751, 28.29614, 0.0, '061-502062', 'node/6968340324'),
  ('n6968556482', 'abc', 'birethanti', 'Hotel Everest Thakali Lodge and Restaurant', 83.77475, 28.30847, 1.5, '061-502047,9745026083,9815150341', 'node/6968556482'),
  ('n6968726635', 'abc', 'nayapul', 'New Saksham Hotel & Restaurant', 83.76841, 28.29914, 0.1, '9806599288,061502020', 'node/6968726635'),
  ('n6968726647', 'abc', 'nayapul', 'Amrti lodge & Restaurant', 83.76877, 28.29941, 0.2, '9821388903', 'node/6968726647'),
  ('n6970851421', 'abc', 'nayapul', 'Ambika Hotel', 83.76766, 28.29798, 0.0, null, 'node/6970851421'),
  ('n6970851428', 'abc', 'nayapul', 'Goredaiko Guest House & Restaurant', 83.76772, 28.29814, 0.0, '9806567700,9805257805', 'node/6970851428'),
  ('n6970851446', 'abc', 'nayapul', 'Sandesh Khaja Ghar & Lodge', 83.76805, 28.29842, 0.0, '9867694068', 'node/6970851446'),
  ('n6970851462', 'abc', 'nayapul', 'Annapurna Lodge & Restaurant', 83.76833, 28.29889, 0.1, '9805235364,9804180600', 'node/6970851462'),
  ('n6971489984', 'abc', 'nayapul', 'Ganesh Lodge & Restaurant', 83.76969, 28.30066, 0.4, null, 'node/6971489984'),
  ('n6978890700', 'abc', 'syauli', 'See You Lodge and Restaurant', 83.79514, 28.327, 4.7, '9860532871', 'node/6978890700'),
  ('n7000700448', 'abc', 'nayapul', 'Riverside Lodge and restaurant', 83.7663, 28.29906, 0.0, null, 'node/7000700448'),
  ('w219995229', 'abc', 'syauli', 'Hungry Eye Lodge and Restaurant', 83.79594, 28.32746, 4.8, '9846853420, 9866028171, 9805114433', 'way/219995229')
on conflict (id) do nothing;
