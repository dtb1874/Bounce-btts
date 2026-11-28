import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import LeagueApp from "./LeagueApp";
import PublicLeagueTable from "./PublicLeagueTable";
import PositionRacePortal from "./PositionRacePortal";
import GameweekArchivePortal from "./GameweekArchivePortal";
import SweepTracker from "./SweepTracker";
import StatsCentreEnhancer from "./StatsCentreEnhancer";
import OneOffGameweekPortal from "./OneOffGameweekPortal";
import ValueLeaderPortal from "./ValueLeaderPortal";
import MemberContactAdminPortal from "./MemberContactAdminPortal";
import { loadPublicTableData } from "@/lib/public-table";
import { applyMissedPickPenalties } from "@/lib/missed-picks";

export const dynamic = "force-dynamic";

type ProfileRow = {
  id: string;
  username: string;
  display_name: string;
  role: "ultimate_admin" | "admin" | "member" | "guest";
  approved?: boolean;
  active: boolean;
  slot_number: number | null;
  avatar_portrait_path?: string | null;
  avatar_portrait_url?: string | null;
};

type PredictionRow = {
  id: string;
  gameweek_id: string;
  member_id: string;
  fixture_id: string;
  points_awarded: number | null;
  created_at: string;
  updated_at: string;
};

type ScoreAdjustmentRow = {
  id: string;
  gameweek_id: string;
  member_id: string;
  points: number;
  reason: string;
  source: "automatic" | "admin";
  created_at: string;
  updated_at: string;
};

export default async function HomePage() {
  const admin = createAdminClient();
  const { count } = await admin.from("profiles").select("id", { count: "exact", head: true });
  if ((count ?? 0) === 0) redirect("/setup");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const publicTable = await loadPublicTableData();
    return <PublicLeagueTable {...publicTable} />;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id,username,display_name,role,approved,active,slot_number,avatar_portrait_path")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.approved) redirect("/login");

  await applyMissedPickPenalties(admin).catch(() => 0);

  const [settingsResponse, seasonsResponse, profilesResponse] = await Promise.all([
    supabase.from("league_settings").select("*").eq("id", true).maybeSingle(),
    supabase.from("seasons").select("id,label,is_current,starts_at,ends_at").order("starts_at", { ascending: false }),
    supabase.from("profiles").select("id,username,display_name,role,active,slot_number,avatar_portrait_path").eq("approved", true).order("slot_number"),
  ]);

  const settings = settingsResponse.data;
  const seasons = seasonsResponse.data;
  const profileImages = admin.storage.from("profile-images");
  const withPortraitUrl = <T extends { avatar_portrait_path?: string | null }>(row: T) => ({
    ...row,
    avatar_portrait_url: row.avatar_portrait_path ? profileImages.getPublicUrl(row.avatar_portrait_path).data.publicUrl : null,
  });
  const profiles = (profilesResponse.data ?? []).map(withPortraitUrl);
  const profileWithPortrait = withPortraitUrl(profile);

  const currentSeason = (seasons ?? []).find((season) => season.is_current) ?? null;
  const gameweeksResponse = currentSeason?.id
    ? await supabase.from("gameweeks").select("id,number,status,opens_at,locks_at,season_id,selection_rule_mode,selection_weekday,selection_time,one_off_rule").eq("season_id", currentSeason.id).order("number", { ascending: true })
    : { data: [] };
  const seasonGameweeks = gameweeksResponse.data ?? [];
  const nowIso = new Date().toISOString();
  const openedGameweeks = seasonGameweeks.filter((item) => !item.opens_at || item.opens_at <= nowIso);
  const gameweek =
    openedGameweeks.find((item) => item.status === "open" && item.locks_at > nowIso) ??
    openedGameweeks[openedGameweeks.length - 1] ??
    seasonGameweeks.find((item) => !item.opens_at || item.opens_at <= nowIso) ??
    seasonGameweeks[0] ??
    null;
  const currentGameweekIds = seasonGameweeks.map((item) => item.id);

  const currentFixturesPromise = currentGameweekIds.length
    ? supabase
        .from("fixtures")
        .select("*")
        .in("gameweek_id", currentGameweekIds)
        .order("kickoff_at")
        .order("competition")
        .order("home_team")
    : Promise.resolve({ data: [] as any[], error: null });

  const selectedGameweekFixturesPromise = gameweek?.id
    ? supabase
        .from("fixtures")
        .select("*")
        .eq("gameweek_id", gameweek.id)
        .order("kickoff_at")
        .order("competition")
        .order("home_team")
    : Promise.resolve({ data: [] as any[], error: null });

  const predictionsPromise = currentGameweekIds.length
    ? supabase
        .from("predictions")
        .select("id,gameweek_id,member_id,fixture_id,points_awarded,created_at,updated_at")
        .in("gameweek_id", currentGameweekIds)
    : Promise.resolve({ data: [] as PredictionRow[], error: null });

  const adjustmentsPromise = currentGameweekIds.length
    ? supabase
        .from("score_adjustments")
        .select("id,gameweek_id,member_id,points,reason,source,created_at,updated_at")
        .in("gameweek_id", currentGameweekIds)
    : Promise.resolve({ data: [] as ScoreAdjustmentRow[], error: null });

  const [currentFixturesResponse, selectedGameweekFixturesResponse, predictionResponse, adjustmentResponse] = await Promise.all([
    currentFixturesPromise,
    selectedGameweekFixturesPromise,
    predictionsPromise,
    adjustmentsPromise,
  ]);

  if (predictionResponse.error) throw predictionResponse.error;
  if (adjustmentResponse.error) throw adjustmentResponse.error;
  if (currentFixturesResponse.error) throw currentFixturesResponse.error;
  if (selectedGameweekFixturesResponse.error) throw selectedGameweekFixturesResponse.error;
  const allPredictions = (predictionResponse.data ?? []) as PredictionRow[];
  const allAdjustments = (adjustmentResponse.data ?? []) as ScoreAdjustmentRow[];

  const fixtureMap = new Map<string, any>();
  for (const fixture of currentFixturesResponse.data ?? []) fixtureMap.set(fixture.id, fixture);
  for (const fixture of selectedGameweekFixturesResponse.data ?? []) fixtureMap.set(fixture.id, fixture);

  // The season catalogue can be truncated by PostgREST's row limit.
  // Fetch every selected fixture explicitly, including odds and shot data.
  const pickedFixtureIds = [...new Set(allPredictions.map((prediction) => prediction.fixture_id))];
  const missingFixtureIds = pickedFixtureIds.filter((id) => !fixtureMap.has(id));
  for (let offset = 0; offset < missingFixtureIds.length; offset += 200) {
    const { data, error } = await supabase
      .from("fixtures")
      .select("*")
      .in("id", missingFixtureIds.slice(offset, offset + 200));
    if (error) throw error;
    for (const fixture of data ?? []) fixtureMap.set(fixture.id, fixture);
  }
  if (pickedFixtureIds.some((id) => !fixtureMap.has(id))) {
    throw new Error("Selected fixture data is incomplete");
  }
  const fixtures = Array.from(fixtureMap.values()).sort((a, b) =>
    String(a.kickoff_at).localeCompare(String(b.kickoff_at)) ||
    String(a.competition).localeCompare(String(b.competition)) ||
    String(a.home_team).localeCompare(String(b.home_team))
  );
  const sweepFixtures = pickedFixtureIds.map((id) => fixtureMap.get(id));

  const predictions = allPredictions.filter((prediction) => currentGameweekIds.includes(prediction.gameweek_id));
  const adjustments = allAdjustments.filter((adjustment) => currentGameweekIds.includes(adjustment.gameweek_id));
  const profileRows = profiles as ProfileRow[];
  const seasonLabel = currentSeason?.label ?? settings?.current_season_label ?? "2026/27";

  return (
    <>
      <LeagueApp
        initialProfile={profileWithPortrait}
        initialProfiles={profileRows}
        initialGameweek={gameweek ?? null}
        initialGameweeks={seasonGameweeks}
        initialFixtures={fixtures}
        initialPredictions={predictions}
        initialAdjustments={adjustments}
        seasonLabel={seasonLabel}
        entryFee={Number(settings?.entry_fee ?? 20)}
      />
      {profile.role === "ultimate_admin" && <OneOffGameweekPortal gameweeks={seasonGameweeks} />}
      {profile.role === "ultimate_admin" && <MemberContactAdminPortal />}
      <PositionRacePortal
        profiles={profileRows}
        gameweeks={seasonGameweeks}
        predictions={predictions}
        adjustments={adjustments}
        seasonLabel={seasonLabel}
      />
      <GameweekArchivePortal
        profiles={profileRows}
        gameweeks={seasonGameweeks}
        predictions={predictions}
        fixtures={fixtures}
        seasonLabel={seasonLabel}
      />
      <SweepTracker
        seasonLabel={seasonLabel}
        gameweeks={seasonGameweeks}
        predictions={predictions}
        fixtures={sweepFixtures}
      />
      <StatsCentreEnhancer />
      <ValueLeaderPortal profiles={profileRows} predictions={predictions} fixtures={fixtures} />
    </>
  );
}
