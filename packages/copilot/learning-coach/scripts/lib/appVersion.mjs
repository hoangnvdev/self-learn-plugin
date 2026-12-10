import { VERSION } from './version.mjs';

const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

const compareVersions = (left, right) => {
    const rightParts = right.split('.').map(Number);
    const differences = left.split('.').map((part, index) => Number(part) - rightParts[index]);
    return differences.find((difference) => difference !== 0) ?? 0;
};

const findAdvice = (skillVersion, appVersion) => {
    const difference = compareVersions(skillVersion, appVersion);
    if (difference > 0) return `The learning-coach scripts (${appVersion}) are older than this skill (${skillVersion}). Run setup.mjs again.`;
    if (difference < 0) return `This skill (${skillVersion}) is older than the learning-coach scripts (${appVersion}). Update the learning-coach plugin.`;
    return null;
};

export const checkIsVersion = (text) => VERSION_PATTERN.test(text ?? '');

export const describeAppVersion = (skillVersion, appVersion = VERSION) => ({
    app: appVersion,
    skill: skillVersion,
    advice: findAdvice(skillVersion, appVersion),
});
