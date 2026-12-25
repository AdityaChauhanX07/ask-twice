// Loaded into the web app and the worker with --import. Sends what they ask of SSOJet and Agentboxd
// to the stand-ins in fakes.ts.
const { fetch } = globalThis;

globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (!/\.(ssojet|agentboxd)\.com$/.test(url.hostname)) return fetch(input, init);
  return fetch(`${process.env.FAKES_URL}/${url.hostname}${url.pathname}${url.search}`, init);
};
