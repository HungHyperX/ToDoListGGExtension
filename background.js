const STARTUP_URL = chrome.runtime.getURL("startup.html");

chrome.runtime.onStartup.addListener(() => {
  openWindow(false);
});

chrome.runtime.onInstalled.addListener(() => {
  syncAlarms();
});

chrome.runtime.onMessage.addListener((message) => {
  if (message && message.type === "sync-alarms") syncAlarms();
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "open-todo") openWindow(true);
  if (command === "quick-add") openWindow(true);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith("task-")) return;
  chrome.storage.sync.get(["tasks"], (result) => {
    const tasks = Array.isArray(result.tasks) ? result.tasks : [];
    const taskId = alarm.name.replace("task-", "");
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.done) return;
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icon128.png",
      title: "Nhac viec",
      message: task.text || "Ban co viec can lam."
    });
  });
});

function openWindow(focusInput) {
  const url = focusInput ? `${STARTUP_URL}?focus=1` : STARTUP_URL;
  chrome.windows.create({
    url,
    type: "popup",
    width: 420,
    height: 640,
    focused: true
  });
}

function syncAlarms() {
  chrome.alarms.clearAll(() => {
    chrome.storage.sync.get(["tasks"], (result) => {
      const tasks = Array.isArray(result.tasks) ? result.tasks : [];
      const now = Date.now();
      tasks.forEach((task) => {
        if (!task.dueAt || task.done) return;
        const when = new Date(task.dueAt).getTime();
        if (Number.isNaN(when) || when <= now) return;
        chrome.alarms.create(`task-${task.id}`, { when });
      });
    });
  });
}
