// Share each JSON request within a page. Revalidate when a new page opens
// so HTTP validators can serve unchanged data without downloading it again.
const pending = new Map();
export function fetchJson(path, {priority="auto"}={}) {
  if (!pending.has(path)) {
    pending.set(path, fetch(path,{cache:"no-cache",priority}).then(response=>{
      if(!response.ok) throw new Error("JSON request failed");
      return response.json();
    }).catch(error=>{pending.delete(path);throw error;}));
  }
  return pending.get(path);
}

// Invalid successful payloads must be retrievable again on explicit retry.
export function forgetJson(path) { pending.delete(path); }
