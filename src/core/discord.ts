// Discord Activity support. Only active when the page is opened inside Discord's iframe
// (URL carries ?frame_id=...). On the normal web build this module does nothing and the SDK is never loaded.
// Discord blocks direct requests to other hosts, so Supabase calls are routed through Discord's proxy:
// patchUrlMappings rewrites fetch / XHR / WebSocket URLs for the hosts listed below.
// Developer Portal -> Activities -> URL Mappings must contain: prefix "/supabase" -> target "ojossjmstulivbsovmfn.supabase.co".

/** Discord application (client) id, public. Fill in after creating the app in the Developer Portal. */
const DISCORD_CLIENT_ID = '1577706035563602041';

export const inDiscord = (): boolean => {
  try { return new URLSearchParams(location.search).has('frame_id'); } catch { return false; }
};

/** Resolves once Discord is ready (or immediately outside Discord). Never rejects, never blocks longer than 4s. */
export async function initDiscord(): Promise<void> {
  if (!inDiscord()) return;
  const guard = new Promise<void>((r) => setTimeout(r, 4000));
  const run = (async () => {
    try {
      const { DiscordSDK, patchUrlMappings } = await import('@discord/embedded-app-sdk');
      patchUrlMappings([{ prefix: '/supabase', target: 'ojossjmstulivbsovmfn.supabase.co' }]);
      if (DISCORD_CLIENT_ID.startsWith('__')) return;
      const sdk = new DiscordSDK(DISCORD_CLIENT_ID);
      await sdk.ready();
      (window as any).__discord = sdk;
    } catch (e) {
      console.warn('Discord init failed', e);
    }
  })();
  await Promise.race([run, guard]);
}
