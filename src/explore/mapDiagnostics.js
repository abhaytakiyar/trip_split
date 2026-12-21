const MAP_HOSTS = new Set([
  'tiles.openfreemap.org',
  'server.arcgisonline.com',
  'a.tile.opentopomap.org',
  'b.tile.opentopomap.org',
  'c.tile.opentopomap.org'
]);

export function mapErrorDetails(error) {
  const message = typeof error?.message === 'string' ? error.message : 'Error details unavailable';
  const url = typeof error?.url === 'string' ? error.url : message.match(/https?:\/\/[^\s"'<>]+/i)?.[0];
  let host = '';
  if (url) {
    try {
      const hostname = new URL(url).hostname;
      if (MAP_HOSTS.has(hostname)) host = hostname;
    } catch (parseError) {
      console.warn('Could not parse map error URL:', parseError);
    }
  }
  const sanitized = message.replace(/\b(?:https?:\/\/|blob:|file:)[^\s"'<>]+/gi, '[resource]').slice(0, 300);
  return host ? `${sanitized} (provider: ${host})` : sanitized;
}
