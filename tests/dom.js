// Заглушки браузера для тестов, которые рисуют разделы (импортировать первым).
globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.Notification = { permission: 'default' };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test', platform: '', maxTouchPoints: 0 }, configurable: true });
globalThis.matchMedia = () => ({ matches: false });
globalThis.location = { protocol: 'https:', search: '', pathname: '/' };
export const MODAL = { innerHTML: '' };
globalThis.document = { documentElement: { style: { setProperty() {}, removeProperty() {} }, dataset: {} }, body: { style: {} }, querySelectorAll: () => [], querySelector: s => (s === '#modal' ? MODAL : null), addEventListener() {}, getElementById: () => null };
