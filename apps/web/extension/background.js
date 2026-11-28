/* global chrome -- MV3 扩展全局，eslint no-undef 豁免 */
// MV3 service worker（无 DOM）：应用布局要求 >=1280px，不适合 popup 小窗，
// 故不设 default_popup，改在点击工具栏图标时打开新标签页承载完整应用。
// chrome.tabs.create 无需 "tabs" 权限（该权限仅用于读取标签内容）。
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});
