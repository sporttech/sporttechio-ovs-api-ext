import { FrameState, FrameSubState } from '../model/constants/frameStates.js';
import { getTeamScore } from '../model/AG/performance.utils.js';

const VERSUS_2026 = 24;
const CHALLENGE_CALL_TEAM = new Map([[13, 0], [14, 1]]);
const DISCIPLINES = ['MAG', 'WAG'];
const FRAME_STATUS = new Map(Object.entries(FrameState).map(([name, value]) => [value, name.toLowerCase()]));

export function gplScore(value) {
    if (value == null || value === '') return '';
    const score = Number(value);
    return Number.isFinite(score) ? (score / 1000).toFixed(3) : '';
}

export function gplTeamPoints(value) {
    return value != null ? String(value) : '';
}

function isComplete(frame) {
    return frame?.State === FrameState.PUBLISHED || frame?.State === FrameState.FAILED;
}

function latestPublishedFrame(frame) {
    return frame?.State === FrameState.PUBLISHED ? frame : undefined;
}

function challengeAttempts(frame, frames) {
    const seen = new Set();
    let published;
    let failed = false;
    while (frame && !seen.has(frame)) {
        seen.add(frame);
        if (!published && frame.State === FrameState.PUBLISHED) published = frame;
        if (frame.State === FrameState.FAILED) failed = true;
        frame = frame.PrevAttemptFrameID >= 0 ? frames?.[frame.PrevAttemptFrameID] : undefined;
    }
    return { published, failed };
}

function collectMatch(model, stage) {
    const teams = [{}, {}];
    const blocks = new Map();
    const limit = stage.PerfomanceFramesLimit ?? 0;
    for (const groupID of stage.Groups || []) {
        for (const performanceID of model.Groups?.[groupID]?.Performances || []) {
            const performance = model.Performances?.[performanceID];
            const team = performance?.Team;
            const discipline = performance?.Discipline;
            if (team !== 0 && team !== 1) continue;

            const summary = teams[team];
            const athleteIDs = Array.isArray(performance.Athletes) ? performance.Athletes : [performance.Athletes];
            if (!summary.name) summary.name = model.Athletes?.[athleteIDs[0]]?.Representing;
            summary.points ??= getTeamScore(performance);
            summary.penalty ??= performance.PenaltyAllRoundTeamTTT_G;

            if (discipline !== 0 && discipline !== 1) continue;
            for (let slot = 0; slot < limit; slot++) {
                const performanceNumber = Number(performance.FramePriorities?.[slot]);
                if (!Number.isInteger(performanceNumber) || performanceNumber <= 0) continue;
                const frameKind = stage.FrameTypes?.[slot];
                if (frameKind == null) continue;
                const callTeam = CHALLENGE_CALL_TEAM.get(frameKind);
                const kind = callTeam === undefined ? 'duel' : 'challenge';
                const blockId = kind === 'duel' ? `duel:${performanceNumber}` : `challenge:${frameKind}:${performanceNumber}`;
                if (!blocks.has(blockId)) {
                    blocks.set(blockId, { blockId, kind, performanceNumber, callTeam, sides: [[], []] });
                }
                const frame = model.Frames?.[performance.Frames?.[slot]];
                blocks.get(blockId).sides[discipline][team] = { athleteIDs, frameKind, frame };
            }
        }
    }
    return { teams, blocks: [...blocks.values()] };
}

function writeDiscipline(row, sides, discipline, block, context, blockPoints) {
    const challenge = block.kind === 'challenge';
    const call = challenge ? sides[block.callTeam]?.frame : undefined;
    const noAnswer = isComplete(call) && call.SubState === FrameSubState.CHALLENGE_NO_ANSWER;
    const decided = noAnswer || (isComplete(sides[0]?.frame) && isComplete(sides[1]?.frame));
    const { model, config, profile } = context;

    for (let team = 0; team < 2; team++) {
        const side = sides[team];
        const frame = side?.frame;
        const prefix = `team${team + 1}${discipline}`;
        const attempts = challenge ? challengeAttempts(frame, model.Frames) : undefined;
        const published = challenge ? attempts.published : latestPublishedFrame(frame);
        const points = decided ? frame?.TeamPoints_G : undefined;
        if (points != null) blockPoints[team] = (blockPoints[team] ?? 0) + points;

        const apparatus = challenge && frame?.FrameTypeOverride >= 0 ? frame.FrameTypeOverride : side?.frameKind;
        const challengeState = noAnswer && team !== block.callTeam ? 'no_answer'
            : published ? 'credited' : attempts?.failed ? 'not_credited' : frame ? 'pending' : '';
        row[`${prefix}Name`] = (side?.athleteIDs || [])
            .map(id => model.Athletes?.[id])
            .filter(Boolean)
            .map(athlete => profile(athlete, model.Event).name)
            .filter(Boolean)
            .join(' / ');
        row[`${prefix}Apparatus`] = config.apparatus?.[apparatus]?.name ?? (apparatus == null ? '' : String(apparatus));
        row[`${prefix}Score`] = gplScore(published?.TMarkTTT_G);
        row[`${prefix}Points`] = gplTeamPoints(points);
        row[`${prefix}Status`] = FRAME_STATUS.get(frame?.State) ?? '';
        row[`${prefix}SubState`] = frame?.SubState ?? '';
        row[`${prefix}ChallengeStatus`] = challenge ? challengeState : '';

        if (challenge && team === block.callTeam && !row.challengeGroup) {
            const group = (published || frame)?.DMarkT;
            row.challengeGroup = group === 3 ? 'C' : group === 4 ? 'D' : '';
        }
    }
}

export function buildGPLMatchRows(context, stageId) {
    const stage = context.model.Stages?.[stageId];
    if (!stage || !Object.values(stage.CalcOptions || {}).includes(VERSUS_2026)) return [];

    const { teams, blocks } = collectMatch(context.model, stage);
    blocks.sort((a, b) => a.performanceNumber - b.performanceNumber || (a.callTeam ?? -1) - (b.callTeam ?? -1));
    const sequence = { duel: 0, challenge: 0 };

    return blocks.map(block => {
        const row = {
            blockId: block.blockId,
            stageID: stage.ID ?? stageId,
            kind: block.kind,
            number: ++sequence[block.kind],
            performanceNumber: block.performanceNumber,
            challengeCallTeamID: block.callTeam ?? '',
            challengeGroup: ''
        };
        const blockPoints = [undefined, undefined];
        for (const [index, discipline] of DISCIPLINES.entries()) {
            writeDiscipline(row, block.sides[index], discipline, block, context, blockPoints);
        }
        for (const [id, team] of teams.entries()) {
            const prefix = `team${id + 1}`;
            row[`${prefix}ID`] = id;
            row[`${prefix}Name`] = team.name || '';
            row[`${prefix}BlockPoints`] = gplTeamPoints(blockPoints[id]);
            row[`${prefix}MatchPoints`] = gplTeamPoints(team.points);
            row[`${prefix}MatchPenalty`] = gplTeamPoints(team.penalty);
        }
        return row;
    });
}
