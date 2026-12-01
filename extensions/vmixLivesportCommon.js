import buffer from "circular-buffer";
import { readFile } from 'fs/promises';
import { listTeams } from "../model/query.js";
import { FrameState } from "../model/constants/frameStates.js";
import { registerEndpoint } from "../logRoutes.js";

function getName(a, config) {
    let given = a.GivenName || "";
    if (config?.options?.SplitNameAndPatronimicInGivenName || config?.SplitNameAndPatronimicInGivenName) {
        const parts = given.trim().split(/\s+/);
        given = parts[0] || given;
    }
    return given + " " + (a.Surname || "").toUpperCase();
}

function fullYearsFromDob(athlete, refDate = new Date()) {
    const dob = athlete?.DateOfBirth;
    if (dob === undefined || dob === null || dob === "") {
        return "";
    }
    const birth = new Date(dob);
    if (isNaN(birth.getTime())) {
        return "";
    }
    let age = refDate.getFullYear() - birth.getFullYear();
    const m = refDate.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && refDate.getDate() < birth.getDate())) {
        age--;
    }
    if (age < 0) {
        return "";
    }
    return String(age);
}

function formatYearsAgeText(years, locale = "en") {
    if (years === undefined || years === null || years === "") {
        return "";
    }
    const yearsNumber = Number(years);
    if (!Number.isFinite(yearsNumber)) {
        return "";
    }

    if (String(locale ?? "en").toLowerCase().startsWith("ru")) {
        const absoluteYears = Math.abs(yearsNumber);
        const mod100 = absoluteYears % 100;
        const mod10 = absoluteYears % 10;
        let noun = "лет";
        if (mod10 === 1 && mod100 !== 11) {
            noun = "год";
        } else if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
            noun = "года";
        }
        return `${years} ${noun}`;
    }

    return `${years} ${yearsNumber === 1 ? "year" : "years"}`;
}

function publicImageUrl(url) {
    const imageUrl = String(url ?? '').trim();
    if (!imageUrl || /^(?:https?:)?\/\//i.test(imageUrl)) return imageUrl;
    const base = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`;
    try {
        return new URL(imageUrl.replace(/^\/+/, ''), `${base.replace(/\/+$/, '')}/`).toString();
    } catch {
        return imageUrl;
    }
}

function isLoopbackHost(hostname) {
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

function normalizeImageUrlHost(url, baseUrl) {
    const imageUrl = String(url ?? '').trim();
    if (!imageUrl || !baseUrl) {
        return imageUrl;
    }
    try {
        const parsedImageUrl = new URL(imageUrl);
        const parsedBaseUrl = new URL(baseUrl);
        if (!isLoopbackHost(parsedImageUrl.hostname) || isLoopbackHost(parsedBaseUrl.hostname)) {
            return imageUrl;
        }
        const basePath = parsedBaseUrl.pathname.replace(/\/+$/, '');
        const imagePath = parsedImageUrl.pathname;
        const prefix = imagePath.startsWith(`${basePath}/`) ? '' : basePath;
        return `${parsedBaseUrl.origin}${prefix}${imagePath}${parsedImageUrl.search}${parsedImageUrl.hash}`;
    } catch {
        return imageUrl;
    }
}

function teamFlagUrl(flag, ovs) {
    return publicImageUrl(normalizeImageUrlHost(flag, process.env.ASSET_BASE_URL || ovs));
}

function transformIds(s_ids, chunkSize, M, chunkFunction, mapFunction) {
    let max = Number(chunkSize);
    if (isNaN(max)) {
        max = 1000;
    }
    const sids = s_ids.split("-").filter(s => !Number.isNaN(Number(s)));
    const chunks = sids.map(sid => chunkFunction(M, max, Number(sid))).flat();
    return chunks.map(mapFunction);
}

function newStartListChunk(event, competition, stage, group, groupIdx, chunk) {
    return {
		event: event,
		competition: competition,
        stage: stage,
        group: group,
		chunk: chunk,
		groupIdx: groupIdx,
        performances: []
    };
}

function splitStartListChunks(data, max, sid, getRepr = getPerformanceRepresentation, extendPerformance = ()=>{}) {
    const chunks = [];
	const event = data.Event;
    const stage = data?.Stages && data.Stages[sid];

    if (stage === undefined) {
        return [];
    }
	const competition = data.Competitions[stage.CompetitionID];

	for (const [idx, gid] of stage.Groups.entries()) {
		const group = data.Groups[gid];
		let chunkCount = 1;
		let chunk = newStartListChunk(event, competition, stage, group, idx, chunkCount);
		for (const [pidx, pid] of group.Performances.entries()) {
			const performance = data.Performances[pid];
            const out = {
				athlete: getRepr(performance, data),
				order: pidx + 1
			}
            extendPerformance(out, performance, data);
			chunk.performances.push(out);
			if (chunk.performances.length >= max && max > 0) {
				chunks.push(chunk);
				chunkCount++;
				chunk = newStartListChunk(event, competition, stage, group, idx, chunkCount);
			}
		}
		chunks.push(chunk);
	}

    return chunks;
}

function newResultsChunk(event, competition, stage) {
    return {
		event: event,
		competition: competition,
        stage: stage,
        performances: []
    };
}

export function getPerformanceRank(p) {
    return p.Rank_G;
}
export function getPerformanceScore(p) {
    return p.MarkTTT_G;
}
function getPerformanceRepresentation(p, M) {
    return M.Athletes[p.Athletes[0]];
}

function setResultsOptionsDefault(options) {
    if (!options.getRepr) {
        options.getRepr = getPerformanceRepresentation;
    }
    if (!options.getRank) {
        options.getRank = getPerformanceRank;
    }
    if (!options.getScore) {
        options.getScore = getPerformanceScore;
    }
    if (!options.extendPerformance) {
        options.extendPerformance = () => {};
    }
    if (!options.extendChunk) {
        options.extendChunk = () => {};
    }
    if (!options.groupPerformances) {
        options.groupPerformances = (pfs) => {return pfs}
    }
    if (!options.comparePerformances) {
        options.comparePerformances = (p1, p2) => p1.rank - p2.rank;
    }
}
function splitResultsChunks(data, max, sid, options = {}) {
    setResultsOptionsDefault(options);
	let performances = [];
	const event = data.Event;
	const stage = data?.Stages && data.Stages[sid];
	const competition = data.Competitions[stage.CompetitionID];

    for (const gid of stage.Groups) {
        const group = data.Groups[gid];
		for (const pid of group.Performances) {
			const performance = data.Performances[pid];
            const out = {
				athlete: options.getRepr(performance, data), 
				rank: options.getRank(performance),
				score: options.getScore(performance),
			}
            options.extendPerformance(out, performance, data);
			performances.push(out);
		}
    }
    performances = options.groupPerformances(performances);
	performances.sort(options.comparePerformances);
	const chunks = [];
	const chunkSize = max > 0 ? max : performances.length || 1;
	for (let i = 0; i < performances.length; i += chunkSize) {
	    const chunk = newResultsChunk(event, competition, stage);
		chunk.performances = performances.slice(i, i + chunkSize);
        options.extendChunk(chunk)
    	chunks.push(chunk);
	}
    return chunks;
}

function newSessionChunk(data, event, session, fids, chunkIdx, startFrameIdx, getRepr = getPerformanceRepresentation, extendPerformance = ()=>{}) {
    const chunk = {
        chunkIdx: chunkIdx,
        event: event,
        session: session,
        performances: []
    }
    let order = startFrameIdx;
    for (const fid of fids) {
        const frame = data.Frames[fid];
        const performance = data.Performances[frame.PerformanceID];
        const group = data.Groups[performance.GroupID];
        const stage = data.Stages[group.StageID];
        const competition = data.Competitions[stage.CompetitionID];
        const out = {
            athlete: getRepr(performance, data),
            frame: frame,
            performance: performance,
            competition: competition,
            stage: stage,
            group: group,
            order: order+1
        }
        order++
        extendPerformance(out, performance, data)
        chunk.performances.push(out);
    }
    return chunk;
}

function splitSessionChunks(data, max, sid, getRepr = getPerformanceRepresentation, extendPerformance = ()=>{}) {
	const event = data.Event;
    const session = data.Sessions[sid];
    if (session === undefined) {
        return [];
    }
    const frames = session.Frames;
	const chunks = [];
	const chunkSize = max;
    for (let i = 0; i < frames.length; i += chunkSize) {
	    const chunk = newSessionChunk(data, event, session, frames.slice(i, i+chunkSize), chunks.length, i, getRepr, extendPerformance);
    	chunks.push(chunk);
	}
    return chunks;
}

function updateFrameData(frameData, key, performances, get) {
	const lng = performances.length > 8 ? performances.length : 8;
	for (let i = 0; i < lng; i++) {
		if (i < performances.length) {
			frameData[key + "_n" + (i+1)] = get(performances[i]);
		} else {
			frameData[key + "_n" + (i+1)] = "";
		}
	}
}

function processRepresenting(representing, config, event) {
    if (!representing || representing === '') {
        return 'UNKNOWN';
    }
    
    // Если флаг splitRepresentingByComma не включен, возвращаем исходное значение
    if (!config.splitRepresentingByComma) {
        return representing;
    }
    
    const ix = representing.indexOf(', ');
    if (ix === -1) {
        return representing;
    }
    
    // Если есть флаг ShowAthleteCountryFlag в Event, возвращаем часть до запятой (страна)
    // Иначе возвращаем часть после запятой (регион)
    if (event && 'ShowAthleteCountryFlag' in event && event['ShowAthleteCountryFlag'] === true) {
        return representing.substring(0, ix);
    } else {
        return representing.substring(ix + 2);
    }
}

function bindTeam(a, config, event) {
    let representing = a.Representing;
    
    // Применяем логику разбиения по запятой, если включена
    if (config.splitRepresentingByComma) {
        representing = processRepresenting(representing, config, event);
    }
    
    if (representing in config.teams) {
        return config.teams[representing].name;
    }
    return representing;
}
function bindTeam2(a, config, event) {
    let representing = a.Representing;
    
    // Применяем логику разбиения по запятой, если включена
    if (config.splitRepresentingByComma) {
        representing = processRepresenting(representing, config, event);
    }
    
    if (representing in config.teams) {
        if (config.teams[representing].name2 === undefined) {
            return config.teams[representing].name;
        }
        return config.teams[representing].name2;
    }
    return representing;
}
function ovsNamedAssetUrl(name, ovs) {
    if (!name) return '';
    const base = process.env.ASSET_BASE_URL || ovs;
    return `${base.replace(/\/+$/, '')}/static/img/assets/named/${encodeURIComponent(name)}`;
}

function bindTeamFlag(a, config, OVS, event) {
    let representing = a.Representing;
    
    // Применяем логику разбиения по запятой, если включена
    if (config.splitRepresentingByComma) {
        representing = processRepresenting(representing, config, event);
    }
    
    const flag = config.teams?.[representing]?.flag;
    if (flag) return teamFlagUrl(flag, OVS);
    return ovsNamedAssetUrl(representing, OVS);
}

const recentFramesInFoucs = new buffer(10);
export const F_STARTED = FrameState.STARTED;
export const F_PUBLISHED = FrameState.PUBLISHED;
export const F_STATES = {};

F_STATES[F_STARTED] = "started";
F_STATES[F_PUBLISHED] = "published";
function processFrameUodate(frame) {
        if (!("State" in frame)) {
            return
        }
        const state = frame.State;
        if (state in F_STATES) {
            recentFramesInFoucs.enq({
                ID: frame.ID, 
                state: F_STATES[state]
            });
        }
}

function updateFramesInFocus(updateM) {
    if (!("Frames" in updateM)) {
        return;
    }
    if (Object.keys(updateM["Frames"]).length > 10) {
        // Probably that is initial model load, skipping frames monitoring
        // and filling in buffer with Panel frames
        if (!("Panels" in updateM)) {
            return
        }
        for (const panel of Object.values(updateM["Panels"])) {
            if (!("FrameID" in panel)) {
                continue;
            }
            const fid = panel.FrameID;
            if (!(fid in updateM.Frames)) {
                continue;
            }
            processFrameUodate(updateM.Frames[fid]);
        }
        return;
    }
    
    for (const frame of Object.values(updateM["Frames"])) {
        processFrameUodate(frame);
    }
}

function recentFrames() {
    return recentFramesInFoucs.toarray();
}

function recentGroups(M) {
    const frames = recentFrames();
    const gids = [];
    for (const fdata of frames) {
        const fid = fdata.ID;
        const pid = M?.Frames[fid]?.PerformanceID;
        if (pid === undefined) {
            continue;
        }
        const gid = M?.Performances[pid]?.GroupID;
        if (gid === undefined) {
            continue;
        }
        gids.push(gid);
    }
    const groups = Array.from(new Set(gids));
    groups.sort();
    return groups;
}

async function loadCommonConfig(configVar, configDefault) {
    const OVS = process.env.OVS_URL;
    let config = configDefault;
    if (!OVS) {
        throw new Error('OVS_URL environment variable is not set.');
    }
    const cfg = process.env[configVar];
    if (!cfg) {
        console.warn(`${configVar} environment variable is not set, will use default (empty) config`);
    } else {
        console.log(`Loading config from ${cfg}`);
        config = JSON.parse(await readFile(new URL(cfg, import.meta.url)));
    }
    return [OVS, config]
}

function checkTeams(config, teams) {
    let res = [];
    for (const t of teams) {
        const team = {
            team: t,
            data: "not found"
        }
        if (t in config.teams) {
            team.data = config.teams[t];
        } 
        res.push(team);
    }
    return res;
}

function registerCommonEndpoints(app, config, model, addUpdateListner, onStartLists, onResultsLists, onActiveGroups) {
    addUpdateListner(updateFramesInFocus);
    registerEndpoint(app, {
        method: 'get', path: config.root + '/recent-frames', title: 'Recent frames'
    }, (req, res) => {
        res.json({ recentFramesInFoucs: recentFrames()});
    });
    registerEndpoint(app, {
        method: 'get', path: config.root + '/startlists/:sids/chunk/:size', title: 'Start lists',
        parameters: [stageIdsParameter(), chunkSizeParameter()]
    }, (req, res) => {
        const data = onStartLists(req.params.sids, req.params.size) 
        res.json(data);
    });
    registerEndpoint(app, {
        method: 'get', path: config.root + '/results/:sids/chunk/:size', title: 'Results',
        parameters: [stageIdsParameter(), chunkSizeParameter()]
    }, (req, res) => {
        const data = onResultsLists(req.params.sids, req.params.size) 
        res.json(data);
    });
    registerEndpoint(app, {
        method: 'get', path: config.root + '/active-groups', title: 'Active groups'
    }, (req, res) => {
        const data = onActiveGroups();
        res.json(data);
    });
    registerEndpoint(app, {
        method: 'get', path: config.root + '/config', title: 'Extension config'
    }, (req, res) => {
        res.json(config);
    });
    registerEndpoint(app, {
        method: 'get', path: config.root + '/config/checkTeams', title: 'Check configured teams'
    }, (req, res) => {
        res.json(checkTeams(config, listTeams(model)));
    });
}

function stageIdsParameter() {
    return {
        name: 'sids', in: 'path', control: 'text', required: true,
        defaultValue: '0', label: 'Stage IDs'
    };
}

function chunkSizeParameter() {
    return {
        name: 'size', in: 'path', control: 'number', required: true,
        defaultValue: 8, min: 1, label: 'Chunk size'
    };
}

function apparatusParameter(config, multiple = false) {
    const options = Object.values(config.apparatus || {}).map(apparatus => ({
        value: apparatus.name,
        label: apparatus.nameLocalised ? `${apparatus.name} — ${apparatus.nameLocalised}` : apparatus.name
    }));
    return {
        name: 'appt', in: 'path', control: 'enum', required: true,
        defaultValue: multiple ? options.slice(0, 1).map(option => option.value) : (options[0]?.value || ''),
        label: 'Apparatus', options, multiple, separator: '-'
    };
}


export {
    getName,
    fullYearsFromDob,
    formatYearsAgeText,
    publicImageUrl,
    teamFlagUrl,
    ovsNamedAssetUrl,
    transformIds,
    splitStartListChunks,
    splitResultsChunks,
    splitSessionChunks,
    updateFrameData,
    bindTeam,
    bindTeam2,
    bindTeamFlag,
    updateFramesInFocus,
    recentFrames,
    recentGroups,
    loadCommonConfig,
    registerCommonEndpoints,
    stageIdsParameter,
    chunkSizeParameter,
    apparatusParameter,
    getPerformanceRepresentation
};
