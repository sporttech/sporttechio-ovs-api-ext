import { bindTeamFlag, formatYearsAgeText, loadCommonConfig, ovsNamedAssetUrl } from './vmixLivesportCommon.js';
import { createAthleteProfileResolver } from './athleteProfile.js';
import { athleteGender, athleteLogoUrl, photoWithFallback, silhouetteUrl } from './athleteMedia.js';
import { trackPublishedFrames } from './publishedFrames.js';
import { registerEndpoint } from '../logRoutes.js';
import { buildGPLMatchRows, gplScore, gplTeamPoints } from './gplMatch.js';

function gplApparatus(stage, config) {
    const apparatus = new Map();
    for (const [slot, item] of Object.entries(stage.FrameTypes || {})) {
        const index = Number(slot);
        if (!Number.isInteger(index) || index < 0 || index >= (stage.PerfomanceFramesLimit ?? Infinity)) continue;
        const id = item && typeof item === 'object'
            ? item.ID ?? item.Id ?? item.ApparatusID ?? item.ApparatusId ?? item.TypeID ?? item.TypeId
            : item;
        const name = config.apparatus?.[id]?.name || (typeof item === 'string' ? item : '');
        if (!name || name === 'REST' || name === 'VAULT2') continue;
        if (!apparatus.has(name)) apparatus.set(name, []);
        apparatus.get(name).push(index);
    }
    return apparatus;
}

function gplPlaceholderRow(groupIndex, gender, apparatus, config, { logo, teamID }) {
    const placeholderImage = silhouetteUrl({ Gender: gender }, config);
    const row = {
        event: '',
        stage: '',
        group: groupIndex + 1,
        order: '',
        teamID,
        gender,
        name: '',
        givenName: '',
        surname: '',
        age: '',
        ageText: '',
        representing: '',
        Representing: '',
        bib: '',
        scoreTotal: '',
        city: '',
        photo: placeholderImage,
        logo,
        title: '',
        silhouette: placeholderImage,
        reserveStatus: '',
        lastScore: '',
        frameTeamPoints: '',
        performanceTeamPoints: ''
    };
    for (const name of apparatus.keys()) {
        row[`score_${name}`] = '';
    }
    return row;
}

function buildScoreboard({ model, ovs, config, profile, latestPublishedFrame }, stageId, selectedGroupIndices, selectedGender) {
    const stage = model.Stages?.[stageId];
    if (!stage) return [];

    const apparatus = gplApparatus(stage, config);
    const rows = [];
    const representingUrl = ovsNamedAssetUrl(config.GPLRepresenting || 'RUS', ovs);

    for (const [groupIndex, groupId] of (stage.Groups || []).entries()) {
        if (selectedGroupIndices && !selectedGroupIndices.includes(groupIndex)) continue;
        const group = model.Groups?.[groupId];
        const teamIds = new Map();
        const logoByGender = { male: '', female: '' };
        let groupLogo = '';
        for (const [performanceIndex, performanceId] of (group?.Performances || []).entries()) {
            const performance = model.Performances?.[performanceId];
            if (!performance) continue;
            if (performance.Team != null && Number(performance.Team) >= 0) teamIds.set(String(performance.Team), performance.Team);
            const frames = performance.Frames || [];
            const activeFrames = Object.fromEntries(Object.entries(frames)
                .filter(([slot]) => Number(slot) < (stage.PerfomanceFramesLimit ?? Infinity)));
            const lastPublishedFrame = latestPublishedFrame(activeFrames);
            const apparatusScores = {};
            for (const [name, slots] of apparatus) {
                const candidates = Object.fromEntries(slots.map(slot => [slot, frames[slot]]));
                apparatusScores[`score_${name}`] = gplScore(latestPublishedFrame(candidates)?.TMarkTTT_G);
            }
            const athleteIds = Array.isArray(performance.Athletes) ? performance.Athletes : [performance.Athletes];
            for (const athleteId of athleteIds) {
                const athlete = model.Athletes?.[athleteId];
                if (!athlete) continue;
                const gender = athleteGender(athlete);
                if (selectedGender && gender !== selectedGender) continue;
                const profileData = profile(athlete, model.Event);
                const logo = config.EnableAthleteEnrichment === true
                    ? athleteLogoUrl(athlete, profileData, config, ovs, model.Event)
                    : bindTeamFlag(athlete, config, ovs, model.Event);
                if (logo) {
                    if (!logoByGender[gender]) logoByGender[gender] = logo;
                    if (!groupLogo) groupLogo = logo;
                }
                const row = {
                    event: model.Event?.Title || '',
                    stage: stage.Title || stage.Name || String(stageId),
                    group: groupIndex + 1,
                    order: performanceIndex + 1,
                    teamID: performance.Team ?? '',
                    gender,
                    name: profileData.name || '',
                    givenName: athlete.GivenName || '',
                    surname: athlete.Surname || '',
                    age: profileData.age || '',
                    ageText: formatYearsAgeText(profileData.age, config.locale || 'ru'),
                    representing: athlete.Representing || '',
                    Representing: representingUrl,
                    bib: profileData.bib || '',
                    scoreTotal: gplScore(performance.MarkTTT_G),
                    city: profileData.city || '',
                    photo: photoWithFallback(profileData.photo, athlete, config),
                    logo,
                    title: '',
                    silhouette: silhouetteUrl(athlete, config),
                    reserveStatus: profileData.reserveStatus || '',
                    lastScore: gplScore(lastPublishedFrame?.TMarkTTT_G),
                    frameTeamPoints: gplTeamPoints(lastPublishedFrame?.TeamPoints_G),
                    performanceTeamPoints: gplTeamPoints(performance.TeamPoints_G),
                    ...apparatusScores
                };
                rows.push(row);
            }
        }
        const teamId = teamIds.size === 1 ? teamIds.values().next().value : '';
        const placeholderGenders = selectedGender ? [selectedGender] : ['male', 'female'];
        for (const gender of placeholderGenders) {
            rows.push(gplPlaceholderRow(groupIndex, gender, apparatus, config, {
                logo: teamId === '' ? '' : logoByGender[gender] || groupLogo,
                teamID: teamId
            }));
        }
    }
    return rows;
}

export async function register(app, model, addUpdateListener) {
    const [ovs, config] = await loadCommonConfig('CONFIG_VMIX_LIVESPORT_GPL_FILE', { teams: {} });
    const configuredStage = String(config.GPLDefaultStage ?? '').trim();
    const genderTableStage = configuredStage || '5';
    const context = {
        model, ovs, config,
        profile: createAthleteProfileResolver(model, config),
        latestPublishedFrame: trackPublishedFrames(model, addUpdateListener)
    };
    const stageParameter = { name: 'stage', in: 'query', control: 'text', label: 'Stage ID', defaultValue: configuredStage };
    const requestStage = (req, defaultStage = configuredStage) => req.query?.stage || defaultStage
        || Object.keys(model.Stages || {}).at(-1);
    const onGPL = (req, table = {}) => buildScoreboard(context, requestStage(req, table.gender ? genderTableStage : configuredStage),
        table.groupIndices, table.gender);
    const gplTables = [
        { groupIndices: [0], gender: 'male', path: '/gpl/group/1/male', title: 'GPL — группа 1, мужчины' },
        { groupIndices: [0], gender: 'female', path: '/gpl/group/1/female', title: 'GPL — группа 1, женщины' },
        { groupIndices: [1], gender: 'male', path: '/gpl/group/2/male', title: 'GPL — группа 2, мужчины' },
        { groupIndices: [1], gender: 'female', path: '/gpl/group/2/female', title: 'GPL — группа 2, женщины' },
        { groupIndices: [0, 1], gender: 'female', path: '/gpl/female', title: 'GPL — женщины, группы 1 и 2' },
        { groupIndices: [0, 1], gender: 'male', path: '/gpl/male', title: 'GPL — мужчины, группы 1 и 2' }
    ];
    registerEndpoint(app, {
        method: 'get', path: '/gpl', title: 'GPL vMix scoreboard',
        parameters: [stageParameter]
    }, (req, res) => res.json(onGPL(req)));
    registerEndpoint(app, {
        method: 'get', path: '/gpl/match', title: 'GPL vMix match protocol',
        parameters: [stageParameter]
    }, (req, res) => res.json(buildGPLMatchRows(context, requestStage(req))));
    for (const table of gplTables) {
        registerEndpoint(app, {
            method: 'get', path: table.path, title: table.title,
            parameters: [
                { name: 'stage', in: 'query', control: 'text', label: 'Stage ID', defaultValue: genderTableStage }
            ]
        }, (req, res) => res.json(onGPL(req, table)));
    }
}
