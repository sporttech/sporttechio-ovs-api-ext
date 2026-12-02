# sporttech.io OVS API extension 
This project is an API adapter built with Node.js. It connects to a OVS using EventSource, updates an in-memory data model, and exposes proccessed data via an HTTP API.

## Features

- Connects to a service using EventSource
- Updates data model with received updates
- Exposes the current state of the data model via an HTTP API

## Requirements

- Node.js
- Docker (optional, for containerized deployment)

## Installation

1. Clone the Repository and install dependencies

```sh
git clone git@github.com:sporttech/sporttechio-ovs-api-ext.git
cd sporttechio-ovs-api-ext
npm install
```
2. Edit the OVS URL, request, and config in .env

Edit the OVS basename and request inside the .env file i.e.

```
OVS_URL=https://sporttech.io/events/0aaa0cc5-bc38-4ce6-6dd0-eff5a170a7ed/ovs
OVS_API_REQUEST=/api/event?fetch_event_competitions=true&fetch_competition_stages=true&fetch_stage_groups=true&fetch_group_performances=true&fetch_performance_frames=true&fetch_performance_athletes=true&fetch_panels=true
EXTENSIONS=vmixLivesportAG,vmixLivesportTRA
CONFIG_VMIX_LIVESPORT_AG_FILE="./vmixLivesportAGConfig.json"
CONFIG_VMIX_LIVESPORT_TRA_FILE="./vmixLivesportTRAConfig.json"
```

## Run
```
node index.js
```
or with monitoring:
```
npx nodemon index.js
```

## AG participant and team enrichment

Event-specific production configs are maintained in `sporttech.io-devops`. For local work, put private or event-specific files in the ignored `extensions/local-configs/` directory. Config paths are resolved relative to `extensions/vmixLivesportCommon.js`, for example `CONFIG_VMIX_LIVESPORT_AG_FILE=./local-configs/vmixLivesportAGGPL2026Config.json`.

The GPL 2026 production config is maintained in `sporttech.io-devops/api-ext/roles/shared/vmix-config-samples/RU-AG-GPL-2026/`. The existing `vmixLivesportAGConfig.json` remains the generic AG example in this repository.

`MatchAthleteBy` names a direct field of the OVS `Athlete` object, such as `Bib`, `ExternalID`, `ID`, or `GUID`. Keys in `athletes` must contain values of that field; numeric and string values match equally. Missing or duplicate OVS keys are not enriched. The `bib` output uses `Athlete.Bib` when available and falls back to `ExternalID` for older OVS versions; `UseAthleteIDInsteadOfBib` continues to override both with the internal `Athlete.ID`.

`GET /vmix/ag/teamresults/:sids/chunk/:size` accepts optional `sortBy=TeamID` to order rows by `teamID` instead of team rank (default). The `rank` field still shows the OVS team rank.

`EnableAthleteEnrichment` adds `age`, localized `ageText`, `level`, `city`, `accolades`, and `reserveStatus` to AG startlists, sessions, results, active groups, and stage-group tables. For Russian AG configs, `ageText` contains the correctly declined form such as `17 лет`, `21 год`, or `22 года`, while `age` remains numeric for compatibility. It also allows configured `bib`, `name`, `photo`, `flag`, and `representing` overrides. An athlete's `flag` is served from this adapter and overrides the team logo in athlete rows, while team-result rows continue to use the team logo. Every AG table emits an always-empty `title` column for vMix and a `silhouette` column containing the public fallback-image URL when the athlete’s gender is known and the AG config supplies a usable path in `SilhouettePaths`. `PhotoURL` is always emitted from OVS `Athlete.PhotoURL` when present; with enrichment enabled it follows `AthleteFieldPriority` against `athletes.*.photo`. `EnableTeamEnrichment` adds `teamDescription` to team results and allows team name and flag overrides. Each key in a team's `results` object becomes a separate vMix column: for example, `results.GPL24` and `results.GPL25` produce `GPL24_n1` and `GPL25_n1`. `AthleteFieldPriority` (`ovs` or `config`) selects the preferred source for athlete fields, falling back to the other source when a value is empty. Configured age is the reference number from the supplied GPL document; OVS age is calculated from `DateOfBirth`.

Enriched AG responses also include `ageText` (`ageText_n1`, etc. in list responses), formatted from the selected age. Set `locale` to `ru` for Russian forms such as `21 год`; the default is English, for example `21 years`. Missing or invalid ages produce an empty text value.

`RepresentingPart` (`before`, `after`, `full`, or `event`) selects the part used for representation. `event` follows `ShowAthleteCountryFlag`. `CityRepresentingPart` selects the part considered a city when OVS is preferred. Team entries may define `representing`, `representing2`, `flag`, and `city`; athlete entries may override `representing`, `representing2`, and `city`. `rawRepr` always contains the original OVS value.

In AG versus mode (`CalcModeTeamVersus`), team `score`, `pscore`, `arscore`, and apparatus scores are integer points. Individual routine scores remain gymnastics marks with three decimal places.

`AddApparatusAllRoundScoresToResults` adds per-apparatus all-around contribution columns to `GET /vmix/ag/results/:sids/chunk/:size`, named `ARScore_<APPT>` (for example `ARScore_FLOOR_n1`). Values come from published frames (`TAllRoundMarkTTT_G`, or `MarkAllRoundVaultTTT_G` for vault). `AddApparatusScoresToResults` adds the stage apparatus scores as `Score_<APPT>` from `TMarkTTT_G` / `MarkVaultTTT_G`. `VAULT2` and `REST` are omitted for both flags.

`GET /vmix/ag/stage/:sids/groups` returns the same athlete-per-apparatus rows as `active-groups`, using every group from the requested stage instead of the recent-frame buffer. One stage ID or multiple hyphen-separated IDs are accepted; unknown stages produce no rows.

AG athlete-result tables expose `frameTeamPoints` and `performanceTeamPoints`. In the all-around results table, `frameTeamPoints` is taken from the athlete's latest published exercise; apparatus results, sessions, active groups, and stage groups use their row's exercise. `performanceTeamPoints` is the athlete's current cumulative contribution for the performance.

## GPL scoreboard

Enable `vmixLivesportGPL` for the GPL endpoints. Use `EXTENSIONS=vmixLivesportAG,vmixLivesportGPL` to also keep the AG endpoints. Each extension loads its own config from a path relative to the `extensions/` directory, unless the path is absolute.

```dotenv
CONFIG_VMIX_LIVESPORT_AG_FILE="./vmixLivesportAGConfig.json"
CONFIG_VMIX_LIVESPORT_GPL_FILE="./vmixLivesportGPLConfig.json"
```

The example GPL config includes GPL 2026 profiles. Set `GPLDefaultStage` for your OVS event. All GPL endpoints accept an explicit `stage` query parameter. If the config omits `GPLDefaultStage`, `/gpl` uses the last available stage and the six gender-specific tables use stage `5`. The catalog uses the same defaults as direct requests.

`/gpl` covers every group. `/gpl/group/1/male`, `/gpl/group/1/female`, `/gpl/group/2/male`, and `/gpl/group/2/female` select one group and gender. `/gpl/female` and `/gpl/male` combine the first two groups for the selected gender. The `group` column is the one-based group position in the stage; a group can contain athletes from multiple teams. The `teamID` column comes from the OVS performance. Each selected group retains its vMix placeholder rows.

`lastScore` and `frameTeamPoints` come from the same latest published exercise. `performanceTeamPoints` is the current cumulative contribution for the performance. Each `score_<APPARATUS>` column shows the latest published exercise on that apparatus, including when Challenge slots repeat.

Set `PUBLIC_URL` to the adapter's public URL when vMix connects through a proxy, a published container port, or another hostname. Include any proxy path prefix. The adapter uses it for local photos, flags and silhouettes. Without it, the adapter uses its detected local IP and listening port. `ASSET_BASE_URL` is the OVS asset base and defaults to `OVS_URL`. The `Representing` column contains the OVS flag URL for `GPLRepresenting`, which defaults to `RUS`. The lowercase `representing` column contains the original OVS athlete value.

Event media is installed separately under `static/events/`. The GPL 2026 config uses `static/events/2026GPL/` with `appts/` for named athlete portraits, `photo/` for bib-numbered photos and silhouettes, and `flags/` for local flags. Config values use public paths such as `/events/2026GPL/photo/male-silhouette.png`, because the adapter serves `static/` at its HTTP root. `SilhouettePaths` maps `male` and `female` to optional fallback images. Without the event media, the adapter uses the available OVS photo or team flag and leaves unavailable image fields empty.

### GPL match protocol

`GET /gpl/match?stage=5` returns the Versus 2026 match as flat vMix rows, one per duel or Challenge. It uses the same stage default as `/gpl`. The row's stable `blockId` identifies its kind and OVS performance number. `number` is the displayed sequence within that kind.

- `team1Name` / `team2Name` are the OVS team names. For each of `team1MAG`, `team1WAG`, `team2MAG`, and `team2WAG`, the row has `Name`, `Apparatus`, `Score`, `Points`, `Status`, `SubState`, and `ChallengeStatus` columns.
- Scores appear on publication. Points appear as OVS resolves the MAG or WAG result. Unavailable values are empty strings, and an awarded zero is `"0"`. `Status` comes from the current frame state, for example `started`, `finished`, `published`, or `failed`. `SubState` is the numeric OVS substate. Challenge status indicates whether the call or response was credited, is pending, or has no answer.
- `team1BlockPoints` / `team2BlockPoints` sum the available MAG and WAG points for the row. `team1MatchPoints` / `team2MatchPoints` repeat the current official match score on each row, including OVS team penalties.

For existing adapter installations, include `fetch_frame_attempts=true` in `OVS_API_REQUEST` to receive Challenge attempt history. The supplied `.env.example` includes it.

## Extending API

To extend API one should create `.js` file inside the extensions folder, i.e. `extensions/newEndpoint.js`. 
+ Use `vmixLivesportTRA.js` as example. 
+ Module should export `register` function:
  + `export async function register(app, model, addUpdateListner)`
  + This function will be called on application start
  + `app` is an Express instance
  + `model` is the data object that will contain up-to-date copy of the data from OVS
  + `addUpdateListner` callback function allow to register callback for any model update
+ Register extension routes with `registerEndpoint` from `logRoutes.js`. Its descriptor is exposed by `/endpoints` and rendered as an interactive form on the adapter home page:

```js
registerEndpoint(app, {
    method: 'get',
    path: '/example/:sids',
    title: 'Example',
    parameters: [{
        name: 'sids', in: 'path', control: 'text', required: true,
        defaultValue: '0', label: 'Stage IDs'
    }],
    variants: []
}, handler);
```

Parameter controls can be `text`, `number`, or `enum`; parameters can be placed in the path or query string. Enum options use `{ value, label }`. Set `multiple: true` and `separator: "-"` for a multi-value path parameter. Each named variant contains a `label` and a `values` object used to prefill controls.

+ To load extension on boot edit .env file, add extension name to `EXTENSIONS` section i.e. `EXTENSIONS=newEndpoint`
+ One can use additional enviroment variables, i.e. to pass config filename to the extension


## Docker local build / run
Build docker image:
```
docker build -t sporttech.io/api-ext .
```
Run image on the host 3300 port:
```
 docker run --name "sporttech-api-ext" -p 3300:3000 -v ./.env:/home/node/sporttech.io/api-ext/.env -v ./extensions/vmixLivesportTRAConfig.json:/home/node/sporttech.io/api-ext/extensions/vmixLivesportTRAConfig.json -v ./extensions/vmixLivesportAGConfig.json:/home/node/sporttech.io/api-ext/extensions/vmixLivesportAGConfig.json -d sporttech.io/api-ext
 ```

Push to public dockerhub:
```
docker build --platform linux/amd64 -t sporttech.io/api-ext . 
docker tag sporttech.io/api-ext psholukha/sporttech.io-api-ext
docker push psholukha/sporttech.io-api-ext
```

## Docker on server notes
* Config files are stored in `/sporttech.io/api-ext`, use vi/nano to edit files
* Build and deploy docker image using npm scripts:
  * `npm run docker:build` - Build docker image for linux/amd64 platform
  * `npm run docker:tag` - Tag image for dockerhub
  * `npm run docker:push` - Push image to dockerhub
  * `npm run docker:deploy` - Run all above commands in sequence
* Download docker image: `docker pull psholukha/sporttech.io-api-ext`
* Stop running container: `docker stop CONTRAINER_ID`
* List all containers, including stopped: `docker ps -a`
* Rename container: `docker rename CONTAINER_ID NEW_NAME`
* Run image:
