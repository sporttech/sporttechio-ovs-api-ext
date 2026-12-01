import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
            255: { name: 'Иван Иванов', age: 18, reserveStatus: 'Резерв', flag: '/flags/belarus.svg', photo: '/photo/absent.png' }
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

    return { request, update, routes, listeners };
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
    const { request } = await setup(t);
    const [ivan, pavel] = request('/gpl', { stage: '5' });
    assert.equal(ivan.ageText, '18 лет');
    assert.equal(ivan.givenName, 'Иван');
    assert.equal(ivan.surname, 'Иванов');
    assert.equal(ivan.reserveStatus, 'Резерв');
    assert.equal(ivan.title, '');
    assert.equal(ivan.Representing, 'https://assets.example/event/ovs/static/img/assets/named/RUS');
    assert.equal(ivan.logo, 'https://adapter.example/scoreboard/flags/belarus.svg');
    assert.equal(ivan.silhouette, 'https://adapter.example/scoreboard/photo/male-silhouette.png');
    assert.equal(ivan.photo, ivan.silhouette);
    assert.equal(pavel.photo, 'https://cdn.example/photo?id=2');
});
