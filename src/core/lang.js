// The two languages of the interface. Both texts stand side by side where they are used:
// t('設定', 'Settings'). index.html has settled which one it is before any module runs (the
// address, then the choice kept in the settings, then the browser), and it holds until the
// page loads again. The Japanese signs in the world belong to the scenery and stay.
export const english = globalThis.document?.documentElement.lang === 'en';
export const LANG = english ? 'en' : 'zh-Hant';

export const t = (chinese, inEnglish) => (english ? inEnglish : chinese);

const PLACES = ['1st', '2nd', '3rd'];
export const place = (n) => t(`第 ${n} 名`, PLACES[n - 1] ?? `${n}th`);
export const laps = (n) => t(`${n} 圈`, n === 1 ? '1 lap' : `${n} laps`);
