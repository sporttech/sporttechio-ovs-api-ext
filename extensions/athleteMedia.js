import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import { bindTeamFlag, teamFlagUrl, publicImageUrl } from './vmixLivesportCommon.js';

const SILHOUETTE_PATHS = {
    male: '/photo/male-silhouette.png',
    female: '/photo/female-silhouette.png'
};

const staticRoot = fileURLToPath(new URL('../static', import.meta.url));

export function athleteGender(athlete) {
    const value = [athlete?.Gender, athlete?.Sex, athlete?.GenderName, athlete?.SexName]
        .find(item => item !== undefined && item !== null && String(item).trim() !== '');
    const gender = String(value ?? '').trim().toLowerCase();
    if (['m', 'male', 'man', 'м', 'муж', 'мужской', 'мужчина', '1'].includes(gender)) return 'male';
    if (['f', 'female', 'woman', 'ж', 'жен', 'женский', 'женщина', '2'].includes(gender)) return 'female';
    return '';
}

export function athleteLogoUrl(athlete, profile, config, ovs, event) {
    return publicImageUrl(profile.flag)
        || teamFlagUrl(profile.team?.flag, ovs)
        || bindTeamFlag({ ...athlete, Representing: profile.representing }, config, ovs, event);
}

export function photoWithFallback(url, athlete) {
    const imageUrl = String(url ?? '').trim();
    if (/^(?:https?:)?\/\//i.test(imageUrl)) return imageUrl;
    if (imageUrl) {
        try {
            const pathname = decodeURIComponent(new URL(imageUrl, 'http://local').pathname);
            const imagePath = resolve(staticRoot, pathname.replace(/^\/+/, ''));
            if (imagePath.startsWith(`${staticRoot}${sep}`) && existsSync(imagePath)) return publicImageUrl(imageUrl);
        } catch {
            // Invalid or unavailable local paths use the gender silhouette below.
        }
    }
    return silhouetteUrl(athlete);
}

export function silhouetteUrl(athlete) {
    return publicImageUrl(SILHOUETTE_PATHS[athleteGender(athlete)] || '');
}
