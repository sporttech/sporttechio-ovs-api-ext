import { FrameState } from '../model/constants/frameStates.js';

const trackers = new WeakMap();

export function trackPublishedFrames(model, addUpdateListener) {
    if (trackers.has(model)) return trackers.get(model);

    const publicationOrder = new Map();
    let nextOrder = 0;
    addUpdateListener((update, _model, { modelReset = false } = {}) => {
        if (modelReset) {
            publicationOrder.clear();
            nextOrder = 0;
            return;
        }
        const { deleted = [], ...frames } = update?.Frames || {};
        for (const id of deleted) publicationOrder.delete(String(id));
        for (const [id, patch] of Object.entries(frames)) {
            if (patch?.State === FrameState.PUBLISHED) {
                publicationOrder.set(id, ++nextOrder);
            } else if (patch?.State !== undefined) {
                publicationOrder.delete(id);
            }
        }
    });

    function latestPublishedFrame(frameIds) {
        let latest;
        let latestPublication = 0;
        let latestRotation = -Infinity;
        for (const [slot, id] of Object.entries(frameIds || {})) {
            const frame = model.Frames?.[id];
            if (frame?.State !== FrameState.PUBLISHED || frame.TMarkTTT_G == null ||
                frame.TMarkTTT_G === '' || !Number.isFinite(Number(frame.TMarkTTT_G))) continue;
            const publication = publicationOrder.get(String(id)) || 0;
            const frameRotation = Number(frame.Rotation_G ?? slot);
            const rotation = Number.isFinite(frameRotation) ? frameRotation : Number(slot);
            if (publication > latestPublication ||
                (publication === latestPublication && rotation >= latestRotation)) {
                latest = frame;
                latestPublication = publication;
                latestRotation = rotation;
            }
        }
        return latest;
    }

    trackers.set(model, latestPublishedFrame);
    return latestPublishedFrame;
}
