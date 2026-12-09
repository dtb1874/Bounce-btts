import fs from "node:fs";

// v1.13.5: reject incomplete or impossible fixture shot statistics.
const path = "app/LeagueApp.tsx";
let source = fs.readFileSync(path, "utf8");

if (!source.includes('import ReminderShareButton from "./ReminderShareButton";')) {
  const anchor = 'import DataShareButton from "./DataShareButton";';
  if (!source.includes(anchor)) throw new Error("Could not find LeagueApp share import anchor");
  source = source.replace(anchor, `${anchor}\nimport ReminderShareButton from "./ReminderShareButton";\nimport EnhancedPickPage from "./EnhancedPickPage";\nimport GameweekRecapCard from "./GameweekRecapCard";`);
} else if (!source.includes('import GameweekRecapCard from "./GameweekRecapCard";')) {
  const anchor = 'import EnhancedPickPage from "./EnhancedPickPage";';
  if (!source.includes(anchor)) throw new Error("Could not find enhanced picker import anchor");
  source = source.replace(anchor, `${anchor}\nimport GameweekRecapCard from "./GameweekRecapCard";`);
}

const reminderFunction = /\n  function remindMissingPicks\(\)\{[\s\S]*?\n  \}\n  const finished=/;
if (reminderFunction.test(source)) source = source.replace(reminderFunction, "\n  const finished=");

const oldReminderButton = '{isAdmin&&<button type="button" className="dashboardGoldAction dashboardAdminAction" onClick={remindMissingPicks} disabled={!isOpen||!missingPicks.length} aria-label={missingPicks.length?`Remind ${missingPicks.length} missing picks via WhatsApp`:"All picks are in"}>{missingPicks.length?"Remind Picks":"All Picks In ✓"}</button>}';
const oldNewButton = '{isAdmin&&gameweek&&<ReminderShareButton gameweekNumber={gameweek.number} deadline={gameweek.locks_at} missingNames={missingPicks.map(p=>p.display_name)} disabled={!isOpen||!missingPicks.length}/>}';
const newReminderButton = '{isAdmin&&gameweek&&<ReminderShareButton gameweekNumber={gameweek.number} seasonLabel={seasonLabel} deadline={gameweek.locks_at} missingNames={missingPicks.map(p=>p.display_name)} submittedPicks={picks.filter(p=>p.prediction&&p.fixture).map(p=>({name:p.profile.display_name,fixture:`${p.fixture!.home_team} v ${p.fixture!.away_team}`}))} disabled={!isOpen||!missingPicks.length}/>}';
if (source.includes(oldReminderButton)) source = source.replace(oldReminderButton, newReminderButton);
else if (source.includes(oldNewButton)) source = source.replace(oldNewButton, newReminderButton);
else if (!source.includes("submittedPicks={picks.filter")) throw new Error("Could not find dashboard reminder button");

const dashboardCall = 'fixtures={currentFixtures} predictions={currentPredictions} allPredictions={predictions}';
if (source.includes(dashboardCall)) source = source.replace(dashboardCall, 'fixtures={currentFixtures} allFixtures={fixtures} predictions={currentPredictions} allPredictions={predictions}');
else if (!source.includes('allFixtures={fixtures}')) throw new Error("Could not add all-season fixtures to Dashboard");

const dashboardArgs = 'gameweek,gameweeks,profiles,fixtures,predictions,allPredictions,allAdjustments,adjustment';
if (source.includes(dashboardArgs)) source = source.replace(dashboardArgs, 'gameweek,gameweeks,profiles,fixtures,allFixtures,predictions,allPredictions,allAdjustments,adjustment');
else if (!source.includes('fixtures,allFixtures,predictions')) throw new Error("Could not add allFixtures to Dashboard args");

const dashboardFixtureType = '  fixtures:Fixture[];\n  predictions:Prediction[];';
if (source.includes(dashboardFixtureType)) source = source.replace(dashboardFixtureType, '  fixtures:Fixture[];\n  allFixtures:Fixture[];\n  predictions:Prediction[];');
else if (!source.includes('  allFixtures:Fixture[];')) throw new Error("Could not add allFixtures Dashboard type");

const recapAnchor = '          </div>\n        </article>\n      </div>\n\n      <aside className={`${styles.dashboardSide} mobileDashboardSide`}>';
const recapBlock = '          </div>\n        </article>\n        <GameweekRecapCard profiles={profiles} gameweeks={gameweeks} predictions={allPredictions} adjustments={allAdjustments} fixtures={allFixtures} seasonLabel={seasonLabel}/>\n      </div>\n\n      <aside className={`${styles.dashboardSide} mobileDashboardSide`}>';
if (source.includes(recapAnchor)) source = source.replace(recapAnchor, recapBlock);
else if (!source.includes('<GameweekRecapCard profiles={profiles}')) throw new Error("Could not place structural Gameweek Recap after Everyone at a glance");

const pickPattern = /function PickPage\(\{gameweek,fixtures,predictions,profiles,isOpen,myId,selectFixture\}:\{gameweek:Gameweek\|null;fixtures:Fixture\[\];predictions:Prediction\[\];profiles:Profile\[\];isOpen:boolean;myId:string;selectFixture:\(id:string\)=>void\}\)\{[\s\S]*?\n\}\nfunction FixturesPage/;
if (pickPattern.test(source)) {
  source = source.replace(pickPattern, 'function PickPage({gameweek,fixtures,predictions,profiles,isOpen,myId,selectFixture}:{gameweek:Gameweek|null;fixtures:Fixture[];predictions:Prediction[];profiles:Profile[];isOpen:boolean;myId:string;selectFixture:(id:string)=>void}){return <EnhancedPickPage gameweek={gameweek} fixtures={fixtures} predictions={predictions} profiles={profiles} isOpen={isOpen} myId={myId} selectFixture={selectFixture}/>;}\nfunction FixturesPage');
} else if (!source.includes("return <EnhancedPickPage")) {
  throw new Error("Could not find Make My Pick implementation");
}

// Release-history catch-up: compile entries into the existing React ReleaseHistory
// component. No browser-side release-history DOM bridge, observer or portal.
const releaseHistoryAnchor = 'function ReleaseHistory(){\n  const latest=';
if (source.includes(releaseHistoryAnchor)) {
  const catchup = `function ReleaseHistory(){\n  const catchup=[\n    {version:"1.13.2",date:"10 Sep 2026",summary:"Fixture browser follows selected gameweek",changes:["Made the two-week Fixtures view follow the global gameweek picker instead of staying pinned to the current calendar fortnight","Anchored the browser window to the selected gameweek’s canonical fixture date so future and historical gameweeks show the correct two-week catalogue","Reloaded fixture-browser data whenever the selected gameweek changes while preserving existing search, country and competition browsing"]},\n    {version:"1.13.1",date:"10 Sep 2026",summary:"Fixture preload and gameweek schedule resilience",changes:["Expanded automatic fixture preloading from 15 to 21 days while keeping availability alerts to a 14-day decision window","Prevented false no-fixture alerts until the provider importer has recently attempted the exact canonical fixture date","Made the importer cover every gameweek fixture date in the preload horizon so one-off rounds cannot crowd out a later date","Added a simple Ultimate Admin gameweek-date move control that shifts later normal rounds while preserving gameweek data"]},\n    {version:"1.13.0",date:"7 Sep 2026",summary:"UI Foundation and architecture migration",changes:["Established a behaviour contract and visual-ownership inventory before structural UI work","Added shared design tokens and small behaviour-free surface primitives","Migrated authenticated shell, Dashboard, Make My Pick, Stat Centre, Results, League History, Players and Admin presentation to semantic UI Foundation ownership","Removed superseded runtime visual bridges and legacy override layers while preserving scoring, picks, fixture, sharing and admin behaviour"]},\n    {version:"1.12.1",date:"7 Sep 2026",summary:"Gameweek calendar resilience",changes:["Added automatic warnings up to 14 days ahead when upcoming gameweeks have fewer than 12 eligible fixtures","Added critical alerting when an open or imminent gameweek has zero eligible fixtures","Made manual gameweek opening/deadline changes propagate by the exact delta to later normal gameweeks while leaving one-off rounds fixed","Strengthened protection for international and cup weekends without removing valid lower-league Saturday 3pm selections"]},\n    {version:"1.12.0",date:"5 Sep 2026",summary:"Shot performance and member finishing insights",changes:["Replaced the synthetic Value Leader ROI presentation with direct API-Football shot metrics","Added member averages for total shots, shots on target, goals, shot conversion, shots per goal and BTTS success rate","Added transparent positive and negative shot-performance callouts including Chance Magnet, Sharpshooter, Clinical Picker and Shot Shy","Added post-match shot-stat coverage and backfill support while leaving scoring and league points unchanged"]},\n    {version:"1.11.1",date:"3 Sep 2026",summary:"Member portraits across shares and mobile identity",changes:["Used saved member portraits inline beside names across fixture, table, recap and reminder share images, with initials fallback","Removed the generic portrait strip from shared media so portraits only appear where a member is represented","Added the signed-in member portrait or initials to the mobile burger-menu identity area","Kept share calculations, scoring, fixture data and admin behaviour unchanged"]},\n    {version:"1.11.0",date:"3 Sep 2026",summary:"Release 4 · visual identity and prestige presentation",changes:["Strengthened the Hearts, Edinburgh and St Giles visual identity","Promoted the reigning champion into a premium dynamic plaque with Bounce Cup artwork","Improved portrait presentation and mobile Admin Users styling","Documented visual ownership and safe-edit boundaries"]},\n    {version:"1.10.0",date:"2 Sep 2026",summary:"Release 3 · member profiles and selection UX",changes:["Added Ultimate-Admin-managed member profile and portrait data","Integrated portraits into member presentation with initials fallback","Refined mobile member navigation and selection presentation"]},\n    {version:"1.9.0",date:"2 Sep 2026",summary:"Release 2 · native iOS animated sharing",changes:["Improved native iPhone and iPad animated file sharing","Slowed animated race and sweep exports for easier viewing","Validated the native sharing path on physical iPhone and WhatsApp"]},\n    {version:"1.8.0",date:"2 Sep 2026",summary:"Release 1 · safer gameweek admin and stats",changes:["Added guarded future-gameweek removal","Expanded Value Leader qualification detail","Clarified UK local-time guidance for gameweek administration"]},\n    {version:"1.7.2",date:"29 Aug 2026",summary:"One-off and midweek gameweek controls",changes:["Added one-off gameweek insertion between scheduled rounds","Added configurable eligible kick-off windows","Exposed the controls inside the normal Admin Gameweek workflow"]},\n    {version:"1.7.1",date:"27 Aug 2026",summary:"Gameweek Recap and current-season archive",changes:["Added settled Gameweek Recap to the Dashboard","Added a fixture-level current-season Gameweek Archive in League History","Extended combined shares with recap information after settlement","Made Creature of Habit supporting detail expandable"]},\n    {version:"1.7.0",date:"22–27 Aug 2026",summary:"League race, sweep tracking and sharing reliability",changes:["Added League Position Race and Goals Away From The Sweep trackers","Added animated and public race sharing","Improved reminder sharing and recent team form","Added deadline odds snapshots for historical Stats Centre accuracy"]}\n  ];\n  const latest=`;
  source = source.replace(releaseHistoryAnchor, catchup);
}

const keltyEligibilityReleaseAnchor = '  const catchup=[\n';
if (source.includes(keltyEligibilityReleaseAnchor) && !source.includes('{version:"1.13.3"')) {
  source = source.replace(
    keltyEligibilityReleaseAnchor,
    `${keltyEligibilityReleaseAnchor}    {version:"1.13.3",date:"18 Sep 2026",summary:"Kelty Hearts fixture eligibility fix",changes:["Corrected the Hearts exclusion so it applies to Heart of Midlothian and Hibernian teams without excluding Kelty Hearts","Restored valid Kelty Hearts fixtures to the normal UK Saturday 3pm selection pool","Kept the existing Hearts, Hearts youth, Hibs and Hibernian exclusions unchanged"]},\n`,
  );
}

const singleTapRoussetReleaseAnchor = '  const catchup=[\n';
if (source.includes(singleTapRoussetReleaseAnchor) && !source.includes('{version:"1.13.4"')) {
  source = source.replace(
    singleTapRoussetReleaseAnchor,
    `${singleTapRoussetReleaseAnchor}    {version:"1.13.4",date:"18 Sep 2026",summary:"More discoverable Rousset Easter egg",changes:["Made a single tap on either authenticated Bounce Hearts crest open the existing Rousset Easter egg","Kept the Gilles Rousset picture, wording, event tracking and hidden menu trigger unchanged","Avoided changing other decorative crests or normal app actions"]},\n`,
  );
}

const validShotStatsReleaseAnchor = '  const catchup=[\n';
if (source.includes(validShotStatsReleaseAnchor) && !source.includes('{version:"1.13.5"')) {
  source = source.replace(
    validShotStatsReleaseAnchor,
    `${validShotStatsReleaseAnchor}    {version:"1.13.5",date:"19 Sep 2026",summary:"Shot-stat data quality correction",changes:["Stopped blank fallback-provider shot fields being converted into false zeroes","Excluded impossible scored matches with zero total shots from member conversion statistics and awards","Removed seven invalid covered fixtures so coverage and member comparisons reflect only genuine shot data"]},\n`,
  );
}

const releaseRenderAnchor = '    <details className={styles.releaseItem} open><summary><span><strong>v{latest.version}</strong> · {latest.date}</span><small>{latest.summary}</small></summary><ul>{latest.changes.map(c=><li key={c}>{c}</li>)}</ul></details>';
if (source.includes(releaseRenderAnchor)) {
  source = source.replace(releaseRenderAnchor, '    {catchup.map((r,index)=><details className={styles.releaseItem} key={r.version} open={index===0}><summary><span><strong>v{r.version}</strong> · {r.date}</span><small>{r.summary}</small></summary><ul>{r.changes.map(c=><li key={c}>{c}</li>)}</ul></details>)}\n    <details className={styles.releaseItem}><summary><span><strong>v{latest.version}</strong> · {latest.date}</span><small>{latest.summary}</small></summary><ul>{latest.changes.map(c=><li key={c}>{c}</li>)}</ul></details>');
} else if (!source.includes('catchup.map((r,index)')) {
  throw new Error("Could not place Release History catch-up entries");
}

// Align the existing React-rendered current version/date with the newest release
// entry at build time only; no browser runtime code.
const oldReleaseVersion = 'const RELEASE_VERSION = "1.6.3";';
const oldReleaseDate = 'const RELEASE_DATE = "20 Aug 2026";';
if (source.includes(oldReleaseVersion)) source = source.replace(oldReleaseVersion, 'const RELEASE_VERSION = "1.13.5";');
else if (source.includes('const RELEASE_VERSION = "1.13.4";')) source = source.replace('const RELEASE_VERSION = "1.13.4";', 'const RELEASE_VERSION = "1.13.5";');
else if (source.includes('const RELEASE_VERSION = "1.13.3";')) source = source.replace('const RELEASE_VERSION = "1.13.3";', 'const RELEASE_VERSION = "1.13.5";');
else if (source.includes('const RELEASE_VERSION = "1.13.2";')) source = source.replace('const RELEASE_VERSION = "1.13.2";', 'const RELEASE_VERSION = "1.13.5";');
else if (source.includes('const RELEASE_VERSION = "1.13.1";')) source = source.replace('const RELEASE_VERSION = "1.13.1";', 'const RELEASE_VERSION = "1.13.5";');
else if (source.includes('const RELEASE_VERSION = "1.13.0";')) source = source.replace('const RELEASE_VERSION = "1.13.0";', 'const RELEASE_VERSION = "1.13.5";');
else if (!source.includes('const RELEASE_VERSION = "1.13.5";')) throw new Error("Could not align release version");
if (source.includes(oldReleaseDate)) source = source.replace(oldReleaseDate, 'const RELEASE_DATE = "19 Sep 2026";');
else if (source.includes('const RELEASE_DATE = "18 Sep 2026";')) source = source.replace('const RELEASE_DATE = "18 Sep 2026";', 'const RELEASE_DATE = "19 Sep 2026";');
else if (source.includes('const RELEASE_DATE = "10 Sep 2026";')) source = source.replace('const RELEASE_DATE = "10 Sep 2026";', 'const RELEASE_DATE = "19 Sep 2026";');
else if (source.includes('const RELEASE_DATE = "7 Sep 2026";')) source = source.replace('const RELEASE_DATE = "7 Sep 2026";', 'const RELEASE_DATE = "19 Sep 2026";');
else if (!source.includes('const RELEASE_DATE = "19 Sep 2026";')) throw new Error("Could not align release date");

// v1.13.6: consistent compact fractional odds on screens and shares.
const compactOddsReleaseAnchor = '  const catchup=[\n';
if (!source.includes('{version:"1.13.6"')) {
  if (!source.includes(compactOddsReleaseAnchor)) throw new Error("Could not place compact odds release entry");
  source = source.replace(compactOddsReleaseAnchor, `${compactOddsReleaseAnchor}    {version:"1.13.6",date:"2 Oct 2026",summary:"Consistent compact fractional odds",changes:["Kept familiar fractional odds with a single-digit stake, including 5/2 and 13/8","Converted larger stakes to /1 with two decimal places, including 31/50 to 0.62/1","Applied the same display rule to dashboards, fixture views, recaps, archives and share images"]},\n`);
}
source = source.replace('const RELEASE_VERSION = "1.13.5";', 'const RELEASE_VERSION = "1.13.6";');
source = source.replace('const RELEASE_DATE = "19 Sep 2026";', 'const RELEASE_DATE = "2 Oct 2026";');

// v1.13.7: stable match clock during live refreshes.
const liveClockReleaseAnchor = '  const catchup=[\n';
if (!source.includes('{version:"1.13.7"')) {
  if (!source.includes(liveClockReleaseAnchor)) throw new Error("Could not place live clock release entry");
  source = source.replace(liveClockReleaseAnchor, `${liveClockReleaseAnchor}    {version:"1.13.7",date:"2 Oct 2026",summary:"Stable live match minute display",changes:["Showed LIVE while the first confirmed match minute loads instead of flashing 1H or 2H","Retained the latest confirmed minute during database refreshes within the same match phase","Cleared retained minutes when the phase changes, including half time and full time"]},\n`);
}
source = source.replace('const RELEASE_VERSION = "1.13.6";', 'const RELEASE_VERSION = "1.13.7";');

// v1.13.8: restore complete season statistics.
const seasonStatsReleaseAnchor = '  const catchup=[\n';
if (!source.includes('{version:"1.13.8"')) {
  if (!source.includes(seasonStatsReleaseAnchor)) throw new Error("Could not place season statistics release entry");
  source = source.replace(seasonStatsReleaseAnchor, `${seasonStatsReleaseAnchor}    {version:"1.13.8",date:"28 Nov 2026",summary:"Complete season statistics",changes:["Restored all selected fixture results to the Stat Centre and gameweek archive even when the fixture catalogue exceeds the database query limit","Included full selected-fixture odds and shot data and checked that every selection has a corresponding fixture","Preserved scoring rules and existing sweep tracker behaviour"]},\n`);
}
source = source.replace('const RELEASE_VERSION = "1.13.7";', 'const RELEASE_VERSION = "1.13.8";');
source = source.replace('const RELEASE_DATE = "2 Oct 2026";', 'const RELEASE_DATE = "28 Nov 2026";');

// v1.13.9: rank form by selected period.
const formRankingReleaseAnchor = '  const catchup=[\n';
if (!source.includes('{version:"1.13.9"')) {
  if (!source.includes(formRankingReleaseAnchor)) throw new Error("Could not place form ranking release entry");
  source = source.replace(formRankingReleaseAnchor, formRankingReleaseAnchor + '    {version:"1.13.9",date:"9 Dec 2026",summary:"Form table rankings",changes:["Ranked six, twelve and eighteen gameweek form tables by points earned in the selected period","Matched WhatsApp export ordering to the displayed table","Preserved season standings and scoring"]},\n');
}
source = source.replace('const RELEASE_VERSION = "1.13.8";', 'const RELEASE_VERSION = "1.13.9";');
source = source.replace('const RELEASE_DATE = "28 Nov 2026";', 'const RELEASE_DATE = "9 Dec 2026";');

// v1.13.10: keep form totals visible.
if (!source.includes('{version:"1.13.10"')) {
  const anchor = '  const catchup=[\n';
  if (!source.includes(anchor)) throw new Error("Could not place form total release entry");
  source = source.replace(anchor, anchor + '    {version:"1.13.10",date:"9 Dec 2026",summary:"Form table visibility and completed rounds",changes:["Moved form totals next to player names and ensured long gameweek tables scroll without clipping","Excluded unplayed and unsettled gameweeks before selecting the form period","Kept shared form images aligned with the table"]},\n');
}
source = source.replace('const RELEASE_VERSION = "1.13.9";', 'const RELEASE_VERSION = "1.13.10";');

fs.writeFileSync(path, source);
