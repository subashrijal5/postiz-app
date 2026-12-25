// The code of a channel connected without OAuth is the password, API key or
// cookies themselves. It goes to the connect page through this tab's storage,
// never the URL, which ends up in the browser history and server logs.
const key = (state: string) => `connect-code:${state}`;

export const saveConnectCode = (state: string, code: string) =>
  sessionStorage.setItem(key(state), code);

export const readConnectCode = (state?: string) =>
  (typeof window !== 'undefined' &&
    state &&
    sessionStorage.getItem(key(state))) ||
  '';

export const clearConnectCode = (state?: string) =>
  state && sessionStorage.removeItem(key(state));
