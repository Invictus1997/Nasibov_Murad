export async function copyLink(path, toast) {
  const url = new URL(path, window.location.origin).href;
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(url);
    else copyFallback(url);
    toast.success('Посилання скопійовано');
  } catch {
    toast.error('Не вдалося скопіювати посилання');
  }
}

// navigator.clipboard є лише на HTTPS і localhost.
function copyFallback(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('copy');
}
