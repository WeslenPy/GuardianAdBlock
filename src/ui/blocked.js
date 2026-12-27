const params = new URLSearchParams(location.search);
const url = params.get('url') ?? '';
const $ = (id) => document.getElementById(id);

$('url').textContent = url;
$('rule').textContent = params.get('rule') ?? '';
$('proceed').hidden = !/^https?:\/\//.test(url);

$('back').addEventListener('click', async () => {
  if (history.length > 1) return history.back();
  const tab = await browser.tabs.getCurrent();
  browser.tabs.remove(tab.id);
});
$('proceed').addEventListener('click', async () => {
  await browser.runtime.sendMessage({ action: 'proceed', url });
  location.replace(url);
});
