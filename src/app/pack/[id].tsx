import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { HeightChart } from "@/components/HeightChart";
import { Page } from "@/components/Page";
import { posterInk } from "@/components/Poster";
import { PullUpSheet } from "@/components/PullUpSheet";
import { RouteMap } from "@/components/RouteMap";
import { Warnings } from "@/components/RoutePackSection";
import { TodayPanel } from "@/components/Today";
import { TopBar } from "@/components/TopBar";
import {
  Badge,
  Button,
  Card,
  Chip,
  Empty,
  Loading,
  Segmented,
  T,
} from "@/components/ui";
import { useEvent } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { longDate, rangeLabel } from "@/lib/format";
import {
  KIND,
  MARKER_IMAGES,
  checkState,
  pointAt,
  recordRoutePackUse,
  stayLine,
  useRoutePack,
  type Place,
  type PlaceKind,
  type RoutePack,
} from "@/lib/routePack";
import {
  canSaveOffline,
  offlineState,
  saveOffline,
} from "@/lib/routePackOffline";
import { trekDay } from "@/lib/today";
import type { Event, Region } from "@/lib/types";
import { radius, space, useTheme, useWide } from "@/theme";

type Tab = "today" | "days" | "places" | "warnings" | "info";

/** A Route Pack: the map and everything written about the Route, for the people going. */
export default function RoutePackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, ready } = useAuth();
  const wide = useWide();
  const event = useEvent(id);
  const result = useRoutePack(id, ready && !!userId);
  const status = (result.error as { status?: number } | null)?.status;

  useEffect(() => {
    if (result.data && !result.data.offline) recordRoutePackUse(id, "opened");
  }, [result.data, id]);

  if (result.data) {
    const props = {
      pack: result.data.pack,
      offline: result.data.offline,
      eventTitle: event.data?.title,
      dates: event.data
        ? rangeLabel(event.data.start_date, event.data.end_date)
        : null,
      region: (event.data?.region ?? "other") as Region,
      event: event.data ?? undefined,
    };
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Route Pack" />
        {wide ? (
          <Page maxWidth={1240} footer={false}>
            <WidePack {...props} />
          </Page>
        ) : (
          <PhonePack {...props} />
        )}
      </View>
    );
  }

  let body;
  if (!ready || result.isLoading) body = <Loading />;
  else if (!userId)
    body = (
      <Empty
        title="Sign in to see the Route Pack"
        body="The Route Pack is for the people going on this trek."
        action={
          <Button label="Sign in" onPress={() => router.push("/sign-in")} />
        }
      />
    );
  else
    body = (
      <Empty
        title={
          status === 403
            ? "This is for the group"
            : status === 404
              ? "No Route Pack here"
              : "Could not load the Route Pack"
        }
        body={
          status === 403
            ? "The Route Pack opens once you are going on this trek."
            : status === 404
              ? "This trek does not have a Route Pack."
              : "Check your connection and try again. Once it has loaded, it also works with no signal."
        }
        action={
          <Button
            label="Back to the trek"
            onPress={() => router.replace(`/t/${id}`)}
          />
        }
      />
    );
  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Route Pack" />
      <Page maxWidth={1120} footer={false}>
        {body}
      </Page>
    </View>
  );
}

type PackProps = {
  pack: RoutePack;
  offline: boolean;
  eventTitle?: string;
  dates: string | null;
  region: Region;
  /** For Today, while the trek is on. */
  event?: Event;
};

/** What the map, chart and lists share: the selection, the chart cursor, the colour. */
function usePackState(pack: RoutePack, region: Region) {
  const color = posterInk(region).bg;
  const [selected, setSelected] = useState<string | null>(null);
  const [cursorKm, setCursorKm] = useState<number | null>(null);
  const cursor = useMemo(
    () => (cursorKm == null ? null : pointAt(pack, cursorKm)),
    [pack, cursorKm],
  );
  const stops = useMemo(
    () =>
      pack.places
        .filter((p) => p.kind === "village")
        .map((p) => ({ km: p.km, name: p.name })),
    [pack],
  );
  const highest = useMemo(
    () => Math.max(...pack.places.map((p) => p.ele ?? 0)),
    [pack],
  );
  const picked = selected
    ? (pack.places.find((p) => p.id === selected) ?? null)
    : null;
  return {
    color,
    selected,
    setSelected,
    cursor,
    setCursorKm,
    stops,
    highest,
    picked,
  };
}

function WidePack({ pack, offline, eventTitle, dates, region, event }: PackProps) {
  const s = usePackState(pack, region);
  return (
    <View style={{ gap: space[5] }}>
      <Intro
        pack={pack}
        offline={offline}
        eventTitle={eventTitle}
        dates={dates}
      />
      <View
        style={{
          flexDirection: "row",
          gap: space[6],
          alignItems: "flex-start",
        }}
      >
        <View style={{ flex: 1.25, gap: space[4] }}>
          <RouteMap
            pack={pack}
            color={s.color}
            selected={s.selected}
            onSelect={s.setSelected}
            cursor={s.cursor}
            style={{ height: 540, borderRadius: radius.lg }}
          />
          <Legend color={s.color} />
          <HeightChart
            profile={pack.profile}
            color={s.color}
            stops={s.stops}
            highest={s.highest}
            onScrub={s.setCursorKm}
            height={150}
          />
          {s.picked ? <PickedPlace place={s.picked} /> : null}
          <SaveOffline pack={pack} />
        </View>
        <View style={{ flex: 1 }}>
          <Lists
            pack={pack}
            color={s.color}
            selected={s.selected}
            setSelected={s.setSelected}
            event={event}
            onHere={s.setCursorKm}
          />
        </View>
      </View>
    </View>
  );
}

/** Phones: the map fills the screen and everything else lives in a sheet you pull up. */
function PhonePack({ pack, offline, eventTitle, dates, region, event }: PackProps) {
  const t = useTheme();
  const s = usePackState(pack, region);
  const [h, setH] = useState(0);
  const [sheet, setSheet] = useState(168);
  const onVisible = useCallback((px: number) => setSheet(px), []);
  return (
    <View
      style={{ flex: 1 }}
      onLayout={(e) => setH(e.nativeEvent.layout.height)}
    >
      {/* Wait for the height, so the trail is fitted above the sheet from the start. */}
      {h > 0 ? (
        <RouteMap
          pack={pack}
          color={s.color}
          selected={s.selected}
          onSelect={s.setSelected}
          cursor={s.cursor}
          padding={{ bottom: Math.min(sheet, h * 0.5) }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
      ) : null}
      {h > 0 ? (
        <PullUpSheet
          height={h}
          onVisible={onVisible}
          header={
            <View style={{ gap: space[2] }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space[2],
                }}
              >
                <T v="h2" style={{ flexShrink: 1 }} numberOfLines={1}>
                  {pack.name}
                </T>
                <CheckBadge pack={pack} />
              </View>
              {s.picked ? (
                <PickedPlace
                  place={s.picked}
                  onClose={() => s.setSelected(null)}
                />
              ) : (
                <T v="small" tone="text2" numberOfLines={2}>
                  {offline
                    ? "No connection: showing the copy saved on this device. "
                    : ""}
                  {eventTitle
                    ? `For ${eventTitle}${dates ? `, ${dates}` : ""}.${pack.way?.id ? ` Way in: ${pack.way.name.replace(/^From /, "from ")}.` : ""}`
                    : pack.summary}
                </T>
              )}
            </View>
          }
        >
          <HeightChart
            profile={pack.profile}
            color={s.color}
            stops={s.stops}
            highest={s.highest}
            onScrub={s.setCursorKm}
            height={112}
          />
          <Legend color={s.color} />
          <CheckNote pack={pack} />
          <SaveOffline pack={pack} />
          <View style={{ height: 1, backgroundColor: t.border }} />
          <Lists
            pack={pack}
            color={s.color}
            selected={s.selected}
            setSelected={s.setSelected}
            event={event}
            onHere={s.setCursorKm}
          />
        </PullUpSheet>
      ) : null}
    </View>
  );
}

function Intro({
  pack,
  offline,
  eventTitle,
  dates,
}: {
  pack: RoutePack;
  offline: boolean;
  eventTitle?: string;
  dates: string | null;
}) {
  return (
    <View style={{ gap: space[3] }}>
      <View style={{ gap: space[1] }}>
        <View
          style={{ flexDirection: "row", gap: space[2], alignItems: "center" }}
        >
          <Badge label="Route Pack" tone="accent" />
          <T v="eyebrow" tone="text3">
            Trial
          </T>
        </View>
        <T v="display" accessibilityRole="header">
          {pack.name}
        </T>
        {eventTitle ? (
          <T tone="text2">
            For {eventTitle}
            {dates ? `, ${dates}` : ""}
          </T>
        ) : null}
        {pack.way?.id ? (
          <T v="small" tone="text2">
            Way in: {pack.way.name.replace(/^From /, "from ")}
          </T>
        ) : null}
      </View>
      <CheckNote pack={pack} />
      {offline ? (
        <T v="small" tone="text2">
          No connection: showing the copy saved on this device.
        </T>
      ) : null}
    </View>
  );
}

function CheckBadge({ pack }: { pack: RoutePack }) {
  const state = checkState(pack);
  return (
    <Badge
      label={state === "draft" ? "Draft" : state === "stale" ? "May be out of date" : "Checked"}
      tone={state === "checked" ? "green" : state === "stale" ? "amber" : "neutral"}
    />
  );
}

/** Draft, Checked (and by whom, if they agreed), or Checked long ago. */
function CheckNote({ pack }: { pack: RoutePack }) {
  const t = useTheme();
  const state = checkState(pack);
  const when = pack.checked_on_trail ? longDate(pack.checked_on_trail) : "";
  const by = pack.checked_by_guide
    ? `reviewed by ${pack.checked_by_guide}, a licensed guide who works this route,`
    : "reviewed by a licensed guide who works this route";
  const tone = state === "checked" ? "green" : "amber";
  return (
    <View
      style={{
        backgroundColor: state === "checked" ? t.greenBg : t.amberBg,
        borderRadius: radius.md,
        padding: space[4],
        gap: 2,
      }}
    >
      <T v="strong" tone={tone}>
        {state === "draft"
          ? "Draft: not yet checked on the trail"
          : state === "stale"
            ? `Checked ${when}: may be out of date`
            : `Checked ${when}`}
      </T>
      <T v="small" tone="text2">
        {state === "draft"
          ? "Written from OpenStreetMap and public sources. Lodges open and close and phone numbers change, so check with your guide and ring ahead."
          : state === "stale"
            ? `It was ${by} and we rang the teahouses, but that was more than a season ago. Ring ahead before you rely on it.`
            : `${by.charAt(0).toUpperCase()}${by.slice(1)} and we rang the teahouses. Each teahouse shows when we last spoke to it.`}
      </T>
    </View>
  );
}

function Lists({
  pack,
  color,
  selected,
  setSelected,
  event,
  onHere,
}: {
  pack: RoutePack;
  color: string;
  selected: string | null;
  setSelected: (id: string | null) => void;
  event?: Event;
  onHere: (km: number | null) => void;
}) {
  // While the trek is on, Today comes first.
  const day = event ? trekDay(event) : null;
  const [tab, setTab] = useState<Tab>(day ? "today" : "days");
  const villageId = (name: string) =>
    pack.places.find((p) => p.kind === "village" && p.name === name)?.id ??
    null;
  return (
    <View style={{ gap: space[4] }}>
      <Segmented<Tab>
        options={[
          ...(day ? [{ value: "today" as const, label: "Today" }] : []),
          { value: "days", label: "Days" },
          { value: "places", label: "Places" },
          { value: "warnings", label: "Take care" },
          { value: "info", label: "Permits" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "today" && day && event ? (
        <TodayPanel
          pack={pack}
          event={event}
          day={day}
          onPick={(pid) => setSelected(pid)}
          onHere={onHere}
        />
      ) : null}
      {tab === "days" ? (
        <Days
          pack={pack}
          color={color}
          onPick={(name) => setSelected(villageId(name))}
        />
      ) : null}
      {tab === "places" ? (
        <Places
          pack={pack}
          selected={selected}
          onPick={(pid) => setSelected(selected === pid ? null : pid)}
        />
      ) : null}
      {tab === "warnings" ? (
        <Warnings warnings={pack.warnings} onPick={(pid) => setSelected(pid)} />
      ) : null}
      {tab === "info" ? <Info pack={pack} /> : null}
    </View>
  );
}

function Legend({ color }: { color: string }) {
  const kinds: Exclude<PlaceKind, "village">[] = [
    "teahouse",
    "checkpoint",
    "hazard",
    "water",
    "health",
    "viewpoint",
  ];
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        columnGap: space[4],
        rowGap: space[2],
      }}
    >
      <LegendItem label="Trail">
        <View
          style={{
            width: 18,
            height: 4,
            borderRadius: 2,
            backgroundColor: color,
          }}
        />
      </LegendItem>
      <LegendItem label="Stops">
        <View
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: "#191613",
            borderWidth: 2,
            borderColor: "#FFFFFF",
          }}
        />
      </LegendItem>
      {kinds.map((k) => (
        <LegendItem key={k} label={KIND[k].plural}>
          <Image source={MARKER_IMAGES[k]} style={{ width: 18, height: 18 }} />
        </LegendItem>
      ))}
    </View>
  );
}

function LegendItem({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {children}
      <T v="small" tone="text2">
        {label}
      </T>
    </View>
  );
}

function PickedPlace({
  place,
  onClose,
}: {
  place: Place;
  onClose?: () => void;
}) {
  const t = useTheme();
  return (
    <Card
      style={{
        padding: space[3],
        paddingRight: onClose ? space[8] : space[3],
        gap: 2,
      }}
    >
      <PlaceText place={place} />
      {onClose ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={10}
          onPress={onClose}
          style={{ position: "absolute", top: space[2], right: space[3] }}
        >
          <T tone="text3" style={{ fontSize: 18 }}>
            ×
          </T>
        </Pressable>
      ) : null}
      {place.source === "osm" ? null : (
        <T v="micro" tone="text3" style={{ marginTop: 2, color: t.text3 }}>
          Added by Vailo
        </T>
      )}
    </Card>
  );
}

function PlaceIcon({ kind, size = 20 }: { kind: PlaceKind; size?: number }) {
  if (kind === "village")
    return (
      <View
        style={{
          width: size * 0.55,
          height: size * 0.55,
          borderRadius: size,
          backgroundColor: "#191613",
          margin: size * 0.22,
        }}
      />
    );
  return (
    <Image source={MARKER_IMAGES[kind]} style={{ width: size, height: size }} />
  );
}

function PlaceText({ place }: { place: Place }) {
  return (
    <>
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}
      >
        <PlaceIcon kind={place.kind} />
        <T v="strong" style={{ flexShrink: 1 }}>
          {place.name}
        </T>
      </View>
      <T v="small" tone="text2" style={{ marginLeft: 28 }}>
        {KIND[place.kind].label}
        {place.ele ? ` · ${place.ele.toLocaleString("en-US")} m` : ""}
        {` · ${place.km} km along the trail`}
      </T>
      {place.stay && stayLine(place.stay) ? (
        <T
          v="small"
          tone={place.stay.season === "closed" ? "red" : "text"}
          style={{ marginLeft: 28 }}
        >
          {stayLine(place.stay)}
        </T>
      ) : null}
      {place.stay?.confirmed ? (
        <T v="micro" tone="text3" style={{ marginLeft: 28 }}>
          Confirmed by phone {longDate(place.stay.confirmed)}
        </T>
      ) : null}
      {place.note ? (
        <T v="small" tone="text2" style={{ marginLeft: 28 }}>
          {place.note}
        </T>
      ) : null}
      {place.phone ? (
        <View style={{ marginLeft: 28 }}>
          <Phones phone={place.phone} />
        </View>
      ) : null}
    </>
  );
}

/** Numbers in OpenStreetMap are written many ways; dial them from abroad too. */
function dialable(n: string) {
  const d = n.replace(/[^+\d]/g, "");
  if (d.startsWith("+")) return d;
  if (d.startsWith("977")) return `+${d}`;
  if (d.startsWith("0")) return `+977${d.slice(1)}`;
  return `+977${d}`;
}

function Phones({ phone }: { phone: string }) {
  const numbers = phone
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 3);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[3] }}>
      {numbers.map((n) => (
        <Pressable
          key={n}
          accessibilityRole="link"
          accessibilityLabel={`Call ${n}`}
          onPress={() => Linking.openURL(`tel:${dialable(n)}`)}
        >
          <T v="small" tone="blue" style={{ textDecorationLine: "underline" }}>
            {n}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

function Days({
  pack,
  color,
  onPick,
}: {
  pack: RoutePack;
  color: string;
  onPick: (village: string) => void;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: space[3] }}>
      <T tone="text2">{pack.summary}</T>
      {pack.stages.map((s) => (
        <Pressable
          key={s.day}
          accessibilityRole="button"
          accessibilityLabel={`Day ${s.day}, ${s.from} to ${s.to}. Show on the map`}
          onPress={() => onPick(s.to)}
        >
          <Card style={{ padding: space[4], gap: space[2] }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: space[2],
              }}
            >
              <T v="eyebrow" tone="text3">
                Day {s.day}
              </T>
              <T v="micro" tone="text3">
                about {s.hours[0]}–{s.hours[1]} h
              </T>
            </View>
            <T v="h3">
              {s.from} → {s.to}
            </T>
            <HeightChart
              profile={pack.profile}
              color={color}
              from={s.km_from}
              to={s.km_to}
              height={44}
              compact
            />
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                columnGap: space[4],
                rowGap: 2,
              }}
            >
              <Fact label="Distance" value={`${s.km} km`} />
              <Fact label="Up" value={`${s.up_m.toLocaleString("en-US")} m`} />
              <Fact
                label="Down"
                value={`${s.down_m.toLocaleString("en-US")} m`}
              />
              <Fact
                label="Sleep at"
                value={`${s.sleep_m.toLocaleString("en-US")} m`}
              />
            </View>
            <T v="small" tone="text2">
              {s.note}
            </T>
            {s.warning ? (
              <View
                style={{
                  backgroundColor: t.redBg,
                  borderRadius: radius.sm,
                  padding: space[3],
                }}
              >
                <T v="small" tone="red">
                  {s.warning}
                </T>
              </View>
            ) : null}
          </Card>
        </Pressable>
      ))}
      <T v="small" tone="text3">
        Climbs and times are worked out from satellite height data and the trail
        on the map, so treat them as a guide.
      </T>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <T v="micro" tone="text3">
        {label}
      </T>
      <T v="label">{value}</T>
    </View>
  );
}

/** Places along the trail, grouped under the village they are in or near. */
function Places({
  pack,
  selected,
  onPick,
}: {
  pack: RoutePack;
  selected: string | null;
  onPick: (id: string) => void;
}) {
  const t = useTheme();
  const [kind, setKind] = useState<PlaceKind | "all">("all");
  const kinds = useMemo(
    () =>
      [...new Set(pack.places.map((p) => p.kind))].filter(
        (k) => k !== "village",
      ),
    [pack],
  );
  const groups = useMemo(() => {
    const villages = pack.places
      .filter((p) => p.kind === "village")
      .sort((a, b) => a.km - b.km);
    const shown = pack.places.filter(
      (p) => p.kind !== "village" && (kind === "all" || p.kind === kind),
    );
    const nearest = (p: Place) =>
      p.near ??
      villages.reduce(
        (b, v) => (Math.abs(v.km - p.km) < Math.abs(b.km - p.km) ? v : b),
        villages[0],
      ).name;
    return villages
      .map((v) => ({
        village: v,
        places: shown
          .filter((p) => nearest(p) === v.name)
          .sort((a, b) => a.km - b.km),
      }))
      .filter((g) => g.places.length);
  }, [pack, kind]);
  return (
    <View style={{ gap: space[4] }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
        <Chip
          label="All"
          selected={kind === "all"}
          onPress={() => setKind("all")}
        />
        {kinds.map((k) => (
          <Chip
            key={k}
            label={KIND[k].plural}
            selected={kind === k}
            onPress={() => setKind(k)}
          />
        ))}
      </View>
      {groups.map((g) => (
        <View key={g.village.id} style={{ gap: space[1] }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onPick(g.village.id)}
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              gap: space[2],
              paddingHorizontal: space[1],
            }}
          >
            <T v="h3">{g.village.name}</T>
            <T v="small" tone="text3">
              {g.village.ele
                ? `${g.village.ele.toLocaleString("en-US")} m · `
                : ""}
              {g.places.length} {g.places.length === 1 ? "place" : "places"}
            </T>
          </Pressable>
          {g.places.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              onPress={() => onPick(p.id)}
              style={{
                padding: space[3],
                borderRadius: radius.md,
                backgroundColor: selected === p.id ? t.soft : "transparent",
                gap: 2,
              }}
            >
              <PlaceText place={p} />
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

function Info({ pack }: { pack: RoutePack }) {
  return (
    <View style={{ gap: space[5] }}>
      <View style={{ gap: space[2] }}>
        <T v="h3">Getting there</T>
        <T tone="text2">{pack.getting_there}</T>
      </View>
      <View style={{ gap: space[2] }}>
        <T v="h3">Permits</T>
        {pack.permits.map((p) => (
          <View key={p.name} style={{ gap: 2 }}>
            <T v="strong">{p.name}</T>
            <T v="small" tone="text2">
              {p.where}
            </T>
          </View>
        ))}
        <T v="small" tone="text3">
          Permit rules change. Check with your guide before you go.
        </T>
      </View>
      <View style={{ gap: space[2] }}>
        <T v="h3">Where this comes from</T>
        {pack.sources.map((s) => (
          <T key={s} v="small" tone="text2">
            {s}
          </T>
        ))}
        <T v="small" tone="text3">
          Last updated {pack.updated}.
        </T>
      </View>
    </View>
  );
}

function SaveOffline({ pack }: { pack: RoutePack }) {
  const [state, setState] = useState<"none" | "partial" | "saved" | "saving">(
    "none",
  );
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { id } = useLocalSearchParams<{ id: string }>();

  useEffect(() => {
    if (!canSaveOffline) return;
    offlineState(pack.route).then(setState, () => {});
  }, [pack.route]);

  if (!canSaveOffline) {
    return (
      <T v="small" tone="text2">
        To use the map with no signal on the trail, open this Route Pack in the
        Vailo phone app and save it there.
      </T>
    );
  }
  const save = async () => {
    setError(null);
    setState("saving");
    try {
      await saveOffline(pack, setPercent);
      setState("saved");
      recordRoutePackUse(id, "saved_offline");
    } catch (e) {
      setError((e as Error).message);
      setState("partial");
    }
  };
  return (
    <View style={{ gap: space[1] }}>
      <Button
        label={
          state === "saved"
            ? "Map saved for offline"
            : state === "saving"
              ? `Saving the map… ${percent}%`
              : "Save the map for offline"
        }
        variant={state === "saved" ? "secondary" : "primary"}
        onPress={save}
        loading={state === "saving"}
        disabled={state === "saved"}
        full
      />
      <T v="small" tone="text2">
        {state === "saved"
          ? "The map, trail and places work with no signal, and your phone shows where you are."
          : "Do this before you leave Pokhara, on wifi. It takes a few megabytes."}
      </T>
      {error ? (
        <T v="small" tone="red">
          {error}
        </T>
      ) : null}
    </View>
  );
}
