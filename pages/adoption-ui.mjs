import { articleKey, loadAdoptions, toggleAdoption, saveAdoptions } from "./review-data.mjs";

// Attach to daily report cards. No network requests or remote persistence.
export function bindAdoptions(root) {
  let storage;
  try { storage = window.localStorage; } catch {}
  const adopted = loadAdoptions(storage);
  const buttons = [...root.querySelectorAll("[data-adopt-url]")];
  const refresh = () => {
    for (const button of buttons) {
      const active = adopted.has(articleKey(button.dataset.adoptUrl));
      button.textContent = active ? "採用済み・解除" : "採用する";
      button.setAttribute("aria-pressed", String(active));
    }
  };
  for (const button of buttons) {
    button.addEventListener("click", () => {
      toggleAdoption(adopted, button.dataset.adoptUrl, button.dataset.adoptTitle);
      try { saveAdoptions(storage, adopted); }
      catch { alert("ブラウザに採用履歴を保存できませんでした。"); return; }
      refresh();
    });
  }
  refresh();
}
