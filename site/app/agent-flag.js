// The agent can be paused for a visit with ?agent=off. Kept on its own so pages can check it without loading the Agent page.
export const agentOff = () => new URLSearchParams(location.search).get('agent') === 'off';
