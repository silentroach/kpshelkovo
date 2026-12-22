export const userAgentLimit = 512;

export const normalizeUserAgent = (value?: string): string | undefined => {
  const agent = value?.replace(/\p{Cc}/gu, '').trim();
  if (!agent) {
    return;
  }
  return Array.from(agent).slice(0, userAgentLimit).join('');
};
