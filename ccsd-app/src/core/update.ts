/* Looks for a newer release in the project's own GitHub page. Sends nothing about the user. */
import { APP_VERSION, host } from './platform';
const PREFIX = host === 'android' ? 'ccsd-v' : 'ccsd-win-v';
const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
export async function checkUpdate(): Promise<{ version: string; url: string } | null> {
  const r = await fetch('https://api.github.com/repos/jidyanteam-bot/Jidyani/releases?per_page=60', { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const all = ((await r.json()) as { tag_name: string; html_url: string; draft: boolean; prerelease: boolean }[]).filter(x => !x.draft && !x.prerelease && x.tag_name.startsWith(PREFIX)).map(x => ({ version: x.tag_name.slice(PREFIX.length), url: x.html_url }));
  return all.reduce<{ version: string; url: string } | null>((b, x) => (newer(x.version, b?.version ?? APP_VERSION) ? x : b), null);
}
