// Small text helpers for client chat messages, usable in the browser and on the server.
export const MAX_MESSAGE = 4000;

export const clientKey = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();

// Google Chat's syntax for @all is <users/all>.
export const composeMessage = (text, mentionAll) => (mentionAll ? `${text} <users/all>` : text);
export const showMessage = (text) => String(text || '').replace(/<users\/all>/g, '@all');

// A typed message that sounds like "stop the work": the deactivate box is ticked for it (and can be unticked).
export const soundsLikeStop = (text) => /\bstop(?:ping|ped)?\b[^.!?\n]{0,25}\bwork(?:ing)?\b/i.test(String(text || ''));

// A space ID from what an admin pastes: "AAQA…", "spaces/AAQA…" or a chat link. '' if it isn't one.
export function parseSpaceId(value) {
  const v = String(value || '').trim();
  const fromLink = v.match(/(?:spaces|room|space)\/([A-Za-z0-9_-]+)/);
  const id = fromLink ? fromLink[1] : v;
  return /^[A-Za-z0-9_-]{8,40}$/.test(id) ? id : '';
}

// "Client name = SPACE_ID" lines, as pasted by an admin. Notes after the ID are ignored.
export function parseSpaceLines(text) {
  const entries = [];
  const bad = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const at = line.lastIndexOf('=');
    const name = at > 0 ? line.slice(0, at).trim() : '';
    const id = at > 0 ? parseSpaceId(line.slice(at + 1).trim().split(/\s+/)[0]) : '';
    if (name && id) entries.push({ name, spaceId: id });
    else bad.push(line.trim());
  }
  return { entries, bad };
}
