// Fill in to turn on accounts: Supabase > Project settings > API. Both values are public by design;
// row level security protects the data. Never put the service role or secret key here.
export const BACKEND = { host: '', key: '' };
// Local tests can point at test/mock-backend.mjs.
if (location.hostname === '127.0.0.1' && localStorage.getItem('bullio-backend')) Object.assign(BACKEND, { host: localStorage.getItem('bullio-backend'), key: 'test' });
