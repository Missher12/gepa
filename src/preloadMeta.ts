try {
  const title = document.getElementById('page-title');
  const favicon = document.getElementById('favicon') as HTMLLinkElement | null;
  const cache = JSON.parse(localStorage.getItem('fitool_cache') || 'null');
  if (cache?.settings) {
    if (cache.settings.systemTitle && title) title.textContent = cache.settings.systemTitle;
    if (cache.settings.systemFavicon && favicon) favicon.href = cache.settings.systemFavicon;
    if (cache.settings.systemLogo?.startsWith('data:') && favicon) favicon.href = cache.settings.systemLogo;
  }

  const directTitle = localStorage.getItem('systemTitle');
  const directFavicon = localStorage.getItem('systemFavicon');
  if (directTitle && !cache?.settings?.systemTitle && title) title.textContent = directTitle;
  if (directFavicon && !cache?.settings?.systemFavicon && favicon) favicon.href = directFavicon;
} catch {}
