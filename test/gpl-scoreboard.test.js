import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyUpdate } from '../model/update.js';
import { register as registerAG } from '../extensions/vmixLivesportAG.js';
import { register as registerGPL } from '../extensions/vmixLivesportGPL.js';

function createModel() {
    return {
        Event: { Title: 'GPL' },
        Stages: {
            5: { Title: 'Match', Groups: [10, 11], FrameTypes: [1, 13, 13, 14, 14], PerfomanceFramesLimit: 4 },
            8: { Title: 'Tiebreak', Groups: [11], FrameTypes: [1], PerfomanceFramesLimit: 1 }
        },
        Groups: { 10: { Performances: [1, 2, 3] }, 11: { Performances: [4] } },
        Athletes: {
            1: { GivenName: 'Иван', Surname: 'Иванов', Bib: '255', Sex: 'male', Representing: 'Team A' },
            2: { GivenName: 'Pavel', Sex: 'male', Representing: 'Team B', PhotoURL: 'https://cdn.example/photo?id=2' },
            3: { GivenName: 'Anna', Sex: 'female', Representing: 'Team B' },
            4: { GivenName: 'Oleg', Sex: 'male', Representing: 'Team C' }
        },
        Performances: {
            1: { ID: 1, Team: 0, Athletes: [1], Frames: [101, 102, 103, 104, 105], MarkTTT_G: 18000, TeamPoints_G: 8 },
            2: { ID: 2, Team: 1, Athletes: [2] },
            3: { ID: 3, Team: 1, Athletes: [3] },
            4: { ID: 4, Team: 2, Athletes: [4] }
        },
        Frames: {
            101: { State: 3, TMarkTTT_G: 14000, TeamPoints_G: 5, Rotation_G: 1 },
            102: { State: 3, TMarkTTT_G: 4000, TeamPoints_G: 3, Rotation_G: 2 },
            103: { State: 0, TMarkTTT_G: 0, Rotation_G: 3 },
            104: { State: 0, TMarkTTT_G: 0, Rotation_G: 4 },
            105: { State: 3, TMarkTTT_G: 5000, Rotation_G: 5 }
        }
    };
}

async function setup(t, config = {}, extensions = [registerGPL]) {
    const dir = await mkdtemp(join(tmpdir(), 'gpl-scoreboard-'));
    const configFile = join(dir, 'config.json');
    await writeFile(configFile, JSON.stringify({
        MatchAthleteBy: 'Bib', AthleteFieldPriority: 'config', EnableAthleteEnrichment: true,
        apparatus: { 1: { name: 'FLOOR' }, 13: { name: 'CH1' }, 14: { name: 'CH2' } },
        teams: {},
        athletes: {
            255: { name: 'Иван Иванов', age: 18, reserveStatus: 'Резерв', flag: '/events/missing/flag.svg', photo: '/events/missing/portrait.png' }
        },
        ...config
    }));
    const env = {
        CONFIG_VMIX_LIVESPORT_GPL_FILE: configFile,
        CONFIG_VMIX_LIVESPORT_AG_FILE: './vmixLivesportAGConfig.json',
        OVS_URL: 'https://ovs.example/events/match/ovs',
        ASSET_BASE_URL: 'https://assets.example/event/ovs',
        PUBLIC_URL: 'https://adapter.example/scoreboard'
    };
    const previousEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
    Object.assign(process.env, env);
    t.after(async () => {
        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
        await rm(dir, { recursive: true, force: true });
    });

    const model = createModel();
    const routes = new Map();
    const listeners = [];
    const app = { get: (path, handler) => routes.set(path, handler) };
    for (const register of extensions) await register(app, model, listener => listeners.push(listener));

    function request(path, query = {}) {
        let data;
        routes.get(path)({ query, params: {}, get: () => '' }, { json: result => { data = result; } });
        return data;
    }

    function update(patch, options) {
        applyUpdate(model, patch);
        for (const listener of listeners) listener(patch, model, options);
    }

    return { request, update, routes, listeners, model };
}

test('AG and GPL register independently and together', async t => {
    const combinations = [
        { extensions: [registerAG], ag: true, gpl: false, listeners: 2 },
        { extensions: [registerGPL], ag: false, gpl: true, listeners: 1 },
        { extensions: [registerGPL, registerAG], ag: true, gpl: true, listeners: 2 }
    ];
    for (const combination of combinations) {
        await t.test(combination.extensions.map(fn => fn === registerAG ? 'AG' : 'GPL').join(' + '), async subtest => {
            const { routes, listeners, request } = await setup(subtest, {}, combination.extensions);
            assert.equal(routes.has('/vmix/ag/config'), combination.ag);
            assert.equal(routes.has('/gpl'), combination.gpl);
            assert.equal(routes.has('/gpl/match'), combination.gpl);
            assert.equal(listeners.length, combination.listeners);
            if (combination.ag) assert.equal(request('/vmix/ag/config').UseAthleteIDInsteadOfBib, true);
            if (combination.gpl) assert.equal(request('/gpl', { stage: '5' })[0].bib, '255');
        });
    }
});

test('GPL keeps both teams in one group and uses the configured default stage', async t => {
    const { request } = await setup(t, { GPLDefaultStage: 5 });
    const athletes = path => request(path).filter(row => row.name);
    assert.deepEqual(athletes('/gpl').map(row => [row.group, row.teamID]), [[1, 0], [1, 1], [1, 1], [2, 2]]);
    assert.deepEqual(athletes('/gpl/group/1/male').map(row => row.name), ['Иван Иванов', 'Pavel']);
    assert.deepEqual(athletes('/gpl/group/1/female').map(row => row.name), ['Anna']);
    assert.deepEqual(athletes('/gpl/group/2/male').map(row => row.name), ['Oleg']);
    assert.deepEqual(athletes('/gpl/group/2/female'), []);
    assert.deepEqual(athletes('/gpl/male').map(row => row.name), ['Иван Иванов', 'Pavel', 'Oleg']);
    assert.deepEqual(athletes('/gpl/female').map(row => row.name), ['Anna']);
    assert.equal(request('/gpl/group/1/male', { stage: '8' })[0].name, 'Oleg');
    assert.deepEqual(request('/gpl', { stage: '999' }), []);

    const placeholder = request('/gpl/group/1/male').at(-1);
    assert.equal(placeholder.gender, 'male');
    assert.equal(placeholder.teamID, '');
    assert.equal(placeholder.logo, '');
    assert.equal(placeholder.score_CH1, '');
    assert.equal(placeholder.frameTeamPoints, '');
    assert.equal(placeholder.performanceTeamPoints, '');
});

test('without an event default the main GPL table uses the last stage and gender tables use stage 5', async t => {
    const { request } = await setup(t);
    assert.equal(request('/gpl')[0].name, 'Oleg');
    assert.equal(request('/gpl/male')[0].name, 'Иван Иванов');
});

test('GPL Challenge scores and live points follow publications, including on reconnect', async t => {
    const { request, update } = await setup(t);
    const row = () => request('/gpl', { stage: '5' })[0];
    const liveScore = () => [row().lastScore, row().frameTeamPoints];

    assert.equal(row().score_CH1, '4.000');
    assert.equal(row().score_CH2, '');
    assert.equal(row().performanceTeamPoints, '8');
    assert.deepEqual(liveScore(), ['4.000', '3']);

    update({ Frames: { 101: { State: 3, TMarkTTT_G: 14100 } } });
    update({ Frames: { 103: { State: 3, TMarkTTT_G: 3100, TeamPoints_G: 2 } } });
    assert.equal(row().score_CH1, '3.100');
    assert.deepEqual(liveScore(), ['3.100', '2']);

    update({ Frames: { 101: { TeamPoints_G: 7 }, 103: { TeamPoints_G: 0 } } });
    assert.deepEqual(liveScore(), ['3.100', '0']);

    update({ Frames: { 103: { State: 2 } } });
    assert.equal(row().score_CH1, '4.000');
    assert.deepEqual(liveScore(), ['14.100', '7']);

    update({ Frames: { 101: { State: 3 }, 102: { State: 3 } } }, { modelReset: true });
    assert.deepEqual(liveScore(), ['4.000', '3']);
});

test('GPL uses the adapter public URL for local images and preserves remote photo URLs', async t => {
    const eventsRoot = fileURLToPath(new URL('../static/events', import.meta.url));
    await mkdir(eventsRoot, { recursive: true });
    const assetDir = await mkdtemp(join(eventsRoot, 'test-gpl-'));
    t.after(() => rm(assetDir, { recursive: true, force: true }));
    const assetPath = `/events/${basename(assetDir)}`;
    const assetSource = new URL('../static/appts/floor.png', import.meta.url);
    const silhouette = `${assetPath}/male-silhouette.png`;
    const flag = `${assetPath}/flag.png`;
    await Promise.all(['male-silhouette.png', 'flag.png'].map(file => copyFile(assetSource, join(assetDir, file))));
    const { request, model } = await setup(t, {
        SilhouettePaths: { male: silhouette },
        athletes: { 255: { name: 'Иван Иванов', age: 18, reserveStatus: 'Резерв', flag, photo: `${assetPath}/absent.png` } }
    });
    const [ivan, pavel] = request('/gpl', { stage: '5' });
    assert.equal(ivan.ageText, '18 лет');
    assert.equal(ivan.givenName, 'Иван');
    assert.equal(ivan.surname, 'Иванов');
    assert.equal(ivan.reserveStatus, 'Резерв');
    assert.equal(ivan.title, '');
    assert.equal(ivan.Representing, 'https://assets.example/event/ovs/static/img/assets/named/RUS');
    assert.equal(ivan.logo, `https://adapter.example/scoreboard${flag}`);
    assert.equal(ivan.silhouette, `https://adapter.example/scoreboard${silhouette}`);
    assert.equal(ivan.photo, ivan.silhouette);
    assert.equal(pavel.photo, 'https://cdn.example/photo?id=2');
    model.Athletes[1].PhotoURL = 'https://ovs.example/athlete-photo';
    const portrait = request('/gpl', { stage: '5' })[0];
    assert.equal(portrait.photo, model.Athletes[1].PhotoURL);

    await rm(assetDir, { recursive: true });
    const withoutAssets = request('/gpl', { stage: '5' })[0];
    assert.equal(withoutAssets.silhouette, '');
    assert.equal(withoutAssets.photo, model.Athletes[1].PhotoURL);
    assert.equal(withoutAssets.logo, 'https://assets.example/event/ovs/static/img/assets/named/Team%20A');
});

test('GPL match protocol fills one flat row per duel or challenge as OVS results arrive', async t => {
    const { request, update, model } = await setup(t, {
        GPLDefaultStage: 5,
        apparatus: { 1: { name: 'FLOOR' }, 8: { name: 'UBAR' }, 13: { name: 'CH1' }, 14: { name: 'CH2' } }
    });
    model.Stages[5] = {
        ID: 5, CalcOptions: [24], Groups: [10, 11],
        FrameTypes: { 0: 1, 1: 8, 2: 13, 3: 14 }, PerfomanceFramesLimit: 4
    };
    model.Athletes[5] = { GivenName: 'Maria', Representing: 'Team A' };
    model.Groups[10].Performances = [1, 5];
    model.Groups[11].Performances = [2, 3];
    model.Performances = {
        1: { Team: 0, Discipline: 0, Athletes: [1], Frames: { 0: 101, 2: 102 }, FramePriorities: { 0: 1, 2: 2 } },
        2: { Team: 1, Discipline: 0, Athletes: [2], Frames: { 0: 201, 2: 202 }, FramePriorities: { 0: 1, 2: 2 } },
        3: { Team: 1, Discipline: 1, Athletes: [3], Frames: { 1: 301, 3: 302 }, FramePriorities: { 1: 1, 3: 2 } },
        5: { Team: 0, Discipline: 1, Athletes: [5], Frames: { 1: 501 }, FramePriorities: { 1: 1 } }
    };
    model.Frames = {
        101: { State: 3, TMarkTTT_G: 14000, TeamPoints_G: 0 },
        201: { State: 1, TMarkTTT_G: 0, TeamPoints_G: 0 },
        301: { State: 2, TMarkTTT_G: 12800, TeamPoints_G: 0 }
    };
    const match = () => request('/gpl/match');
    const before = match();
    assert.deepEqual(before.map(r => [r.blockId, r.number]), [['duel:1', 1], ['challenge:13:2', 1], ['challenge:14:2', 2]]);
    assert.equal(before[0].team1Name, 'Team A');
    assert.equal(before[0].team2Name, 'Team B');
    assert.equal(before[0].team1MAGName, 'Иван Иванов');
    assert.equal(before[0].team2MAGName, 'Pavel');
    assert.equal(before[0].team1WAGName, 'Maria');
    assert.equal(before[0].team2WAGName, 'Anna');
    assert.equal(before[0].team1MAGScore, '14.000');
    assert.equal(before[0].team1MAGPoints, '');
    assert.equal(before[0].team2MAGStatus, 'started');
    assert.equal(before[0].team2WAGStatus, 'finished');
    assert.equal(before[0].team2WAGScore, '');
    assert.equal(before[0].team1WAGStatus, '');
    assert.equal(before[0].team1BlockPoints, '');
    assert.equal(before[0].team1MatchPoints, '');
    assert.deepEqual(request('/gpl/match', { stage: '8' }), []);

    update({
        Frames: {
            101: { TeamPoints_G: 3 },
            201: { State: 3, TMarkTTT_G: 13200, TeamPoints_G: 0 },
            301: { State: 3, TeamPoints_G: 2 },
            501: { State: 4, SubState: 1, TMarkTTT_G: 0, TeamPoints_G: 0 },
            102: { State: 3, DMarkT: 4, TMarkTTT_G: 4000, FrameTypeOverride: 1, TeamPoints_G: 2 },
            202: { State: 4, PrevAttemptFrameID: 203, TeamPoints_G: 2 },
            203: { State: 3, DMarkT: 3, TMarkTTT_G: 3000 },
            302: { State: 3, SubState: 11, DMarkT: 3, TMarkTTT_G: 3000, TeamPoints_G: 1 }
        },
        Performances: { 1: { TeamMarkTTT_G: 4, PenaltyAllRoundTeamTTT_G: 1 }, 2: { TeamMarkTTT_G: 5 } }
    });
    const [duel, challenge, noAnswer] = match();
    assert.equal(duel.team1WAGStatus, 'failed');
    assert.equal(duel.team1WAGSubState, 1);
    assert.equal(duel.team1WAGScore, '');
    assert.equal(duel.team1WAGPoints, '0');
    assert.equal(duel.team2WAGScore, '12.800');
    assert.deepEqual([duel.team1BlockPoints, duel.team2BlockPoints], ['3', '2']);
    assert.deepEqual([duel.team1MatchPoints, duel.team2MatchPoints, duel.team1MatchPenalty], ['4', '5', '1']);

    assert.equal(challenge.challengeCallTeamID, 0);
    assert.equal(challenge.challengeGroup, 'D');
    assert.equal(challenge.team1MAGApparatus, 'FLOOR');
    assert.equal(challenge.team2MAGStatus, 'failed');
    assert.equal(challenge.team2MAGChallengeStatus, 'credited');
    assert.equal(challenge.team2MAGScore, '3.000');
    assert.deepEqual([challenge.team1BlockPoints, challenge.team2BlockPoints], ['2', '2']);
    assert.equal(challenge.team1MatchPoints, '4');

    assert.equal(noAnswer.challengeCallTeamID, 1);
    assert.equal(noAnswer.team1WAGChallengeStatus, 'no_answer');
    assert.equal(noAnswer.team2WAGChallengeStatus, 'credited');
    assert.equal(noAnswer.team2BlockPoints, '1');
});
