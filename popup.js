document.addEventListener("DOMContentLoaded", () => {
  const input = document.getElementById("taskInput");
  const addBtn = document.getElementById("addBtn");
  const list = document.getElementById("taskList");
  const emptyState = document.getElementById("emptyState");
  const searchInput = document.getElementById("searchInput");
  const filterChips = [...document.querySelectorAll(".filters .chip")];
  const stats = document.getElementById("stats");
  const categorySelect = document.getElementById("categorySelect");
  const prioritySelect = document.getElementById("prioritySelect");
  const dueInput = document.getElementById("dueInput");
  const paletteEl = document.getElementById("palette");
  const fontSizeInput = document.getElementById("fontSize");
  const densityInput = document.getElementById("density");
  const themeButtons = [...document.querySelectorAll("[data-theme]")];
  const newCategoryInput = document.getElementById("newCategory");
  const addCategoryBtn = document.getElementById("addCategory");
  const categoryList = document.getElementById("categoryList");
  const exportBtn = document.getElementById("exportBtn");
  const importBtn = document.getElementById("importBtn");
  const importFile = document.getElementById("importFile");
  const toast = document.getElementById("toast");
  const toastText = document.getElementById("toastText");
  const undoBtn = document.getElementById("undoBtn");

  const PALETTE = ["#f59e0b", "#ef4444", "#2b6cf6", "#10b981", "#8b5cf6", "#f97316", "#0ea5e9"];
  const QUICK_ADD_FOCUS = new URLSearchParams(location.search).get("focus") === "1";

  let tasks = [];
  let settings = getDefaultSettings();
  let uiState = {
    filter: "all",
    search: "",
    dragGroup: null,
    displayIds: []
  };
  let selectedColor = settings.defaultColor;
  let saveTimer = null;
  let backupTimer = null;
  let undoState = null;
  let toastTimer = null;
  const placeholder = null;

  addBtn.onclick = addTaskFromInput;
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addTaskFromInput();
  });
  searchInput.addEventListener("input", (e) => {
    uiState.search = e.target.value.trim().toLowerCase();
    render();
  });
  filterChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      uiState.filter = chip.dataset.filter;
      filterChips.forEach((c) => c.classList.toggle("active", c === chip));
      render();
    });
  });
  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      settings.theme = btn.dataset.theme;
      applySettings();
      saveSoon();
    });
  });
  fontSizeInput.addEventListener("input", () => {
    settings.fontSize = Number(fontSizeInput.value);
    applySettings();
    saveSoon();
  });
  densityInput.addEventListener("input", () => {
    settings.density = Number(densityInput.value);
    applySettings();
    saveSoon();
  });
  addCategoryBtn.addEventListener("click", () => {
    const name = newCategoryInput.value.trim();
    if (!name) return;
    if (!settings.categories.includes(name)) settings.categories.push(name);
    newCategoryInput.value = "";
    refreshCategories();
    saveSoon();
  });
  categorySelect.addEventListener("change", () => {
    settings.lastCategory = categorySelect.value;
    saveSoon();
  });
  prioritySelect.addEventListener("change", () => {
    settings.lastPriority = prioritySelect.value;
    saveSoon();
  });
  exportBtn.addEventListener("click", exportData);
  importBtn.addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", handleImport);
  undoBtn.addEventListener("click", () => {
    if (undoState) {
      tasks.splice(undoState.index, 0, undoState.task);
      undoState = null;
      hideToast();
      saveSoon();
      render();
    }
  });

  list.addEventListener("dragover", (e) => {
    e.preventDefault();
    const dragging = document.querySelector(".dragging");
    if (!dragging) return;
    const group = dragging.dataset.pinned;
    const afterElement = getDragAfterElement(list, e.clientY, group);
    const groupItems = [...list.querySelectorAll(".task-item")].filter(
      (item) => item.dataset.pinned === group && item !== dragging
    );
    if (afterElement == null) {
      const lastItem = groupItems[groupItems.length - 1];
      if (lastItem && lastItem.nextSibling) {
        list.insertBefore(dragging, lastItem.nextSibling);
      } else {
        list.appendChild(dragging);
      }
    } else {
      list.insertBefore(dragging, afterElement);
    }
  });

  list.addEventListener("dragleave", (e) => {
    if (e.relatedTarget && list.contains(e.relatedTarget)) return;
  });

  load();

  function getDefaultSettings() {
    return {
      theme: "light",
      fontSize: 14,
      density: 1,
      defaultColor: "#f59e0b",
      categories: ["Chung", "Cong viec", "Ca nhan"],
      lastCategory: "Chung",
      lastPriority: "med"
    };
  }

  function addTaskFromInput() {
    const text = input.value.trim();
    if (!text) return;
    const category = categorySelect.value || settings.categories[0];
    const priority = prioritySelect.value || "med";
    const dueAt = dueInput.value ? new Date(dueInput.value).toISOString() : null;

    tasks.unshift({
      id: createId(),
      text,
      done: false,
      color: selectedColor || settings.defaultColor,
      category,
      priority,
      dueAt,
      pinned: false,
      createdAt: new Date().toISOString()
    });

    settings.lastCategory = category;
    settings.lastPriority = priority;
    input.value = "";
    dueInput.value = "";
    saveSoon();
    render();
  }

  function createId() {
    return `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  }

  function storageGet(keys, cb) {
    chrome.storage.sync.get(keys, (syncData) => {
      chrome.storage.local.get(keys, (localData) => {
        const merged = {};
        keys.forEach((key) => {
          if (syncData && syncData[key] !== undefined) merged[key] = syncData[key];
          else merged[key] = localData ? localData[key] : undefined;
        });
        cb(merged);
      });
    });
  }

  function storageSet(obj) {
    chrome.storage.sync.set(obj, () => {
      chrome.storage.local.set(obj);
    });
  }

  function load() {
    storageGet(["tasks", "settings"], (result) => {
      settings = { ...getDefaultSettings(), ...(result.settings || {}) };
      tasks = (result.tasks || []).map(normalizeTask);
      selectedColor = settings.defaultColor || "#f59e0b";
      applySettings();
      refreshCategories();
      renderPalette();
      render();
      if (QUICK_ADD_FOCUS) input.focus();
    });
  }

  function normalizeTask(task) {
    return {
      id: task.id || createId(),
      text: task.text || "",
      done: Boolean(task.done),
      color: task.color || settings.defaultColor || "#f59e0b",
      category: task.category || settings.categories?.[0] || "Chung",
      priority: task.priority || "med",
      dueAt: task.dueAt || null,
      pinned: Boolean(task.pinned),
      createdAt: task.createdAt || new Date().toISOString()
    };
  }

  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      storageSet({ tasks, settings });
      chrome.runtime.sendMessage({ type: "sync-alarms" });
      scheduleBackup();
    }, 180);
  }

  function scheduleBackup() {
    clearTimeout(backupTimer);
    backupTimer = setTimeout(() => {
      chrome.storage.local.get(["backup"], (result) => {
        const backup = Array.isArray(result.backup) ? result.backup : [];
        backup.push({
          time: new Date().toISOString(),
          tasks,
          settings
        });
        const trimmed = backup.slice(-10);
        chrome.storage.local.set({ backup: trimmed });
      });
    }, 400);
  }

  function applySettings() {
    document.body.dataset.theme = settings.theme;
    document.body.style.setProperty("--font-size", `${settings.fontSize}px`);
    document.body.style.setProperty("--density", settings.density);
    fontSizeInput.value = settings.fontSize;
    densityInput.value = settings.density;
    themeButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.theme === settings.theme));
  }

  function refreshCategories() {
    categorySelect.innerHTML = "";
    settings.categories.forEach((cat) => {
      const option = document.createElement("option");
      option.value = cat;
      option.textContent = cat;
      categorySelect.appendChild(option);
    });
    if (settings.lastCategory && settings.categories.includes(settings.lastCategory)) {
      categorySelect.value = settings.lastCategory;
    }
    prioritySelect.value = settings.lastPriority || "med";
    renderCategoryList();
  }

  function renderCategoryList() {
    categoryList.innerHTML = "";
    settings.categories.forEach((cat) => {
      const item = document.createElement("div");
      item.className = "tag-item";
      item.textContent = cat;
      if (cat !== "Chung") {
        const remove = document.createElement("button");
        remove.textContent = "x";
        remove.onclick = () => {
          settings.categories = settings.categories.filter((c) => c !== cat);
          tasks.forEach((task) => {
            if (task.category === cat) task.category = "Chung";
          });
          refreshCategories();
          saveSoon();
          render();
        };
        item.appendChild(remove);
      }
      categoryList.appendChild(item);
    });
  }

  function renderPalette() {
    paletteEl.innerHTML = "";
    PALETTE.forEach((color) => {
      const swatch = document.createElement("button");
      swatch.className = "swatch";
      swatch.style.background = color;
      swatch.classList.toggle("active", color === selectedColor);
      swatch.onclick = () => {
        selectedColor = color;
        settings.defaultColor = color;
        renderPalette();
        saveSoon();
      };
      paletteEl.appendChild(swatch);
    });
  }

  function render() {
    list.innerHTML = "";
    const now = Date.now();
    const filtered = tasks.filter((task) => {
      if (uiState.search && !task.text.toLowerCase().includes(uiState.search)) return false;
      if (uiState.filter === "active") return !task.done;
      if (uiState.filter === "done") return task.done;
      if (uiState.filter === "overdue") return !task.done && task.dueAt && new Date(task.dueAt).getTime() < now;
      return true;
    });

    const pinned = filtered.filter((t) => t.pinned);
    const normal = filtered.filter((t) => !t.pinned);
    const display = [...pinned, ...normal];
    uiState.displayIds = display.map((t) => t.id);

    display.forEach((task, index) => {
      const li = document.createElement("li");
      li.className = "task-item";
      if (task.done) li.classList.add("completed");
      if (task.pinned) li.classList.add("pinned");
      li.style.background = hexToRgba(task.color, 0.18);
      li.style.setProperty("--task-color", task.color);
      li.style.animationDelay = `${index * 40}ms`;
      li.draggable = true;
      li.dataset.id = task.id;
      li.dataset.pinned = task.pinned ? "1" : "0";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "check";
      checkbox.checked = task.done;
      checkbox.onchange = () => {
        task.done = checkbox.checked;
        saveSoon();
        render();
      };

      const main = document.createElement("div");
      main.className = "task-main";
      const text = document.createElement("div");
      text.className = "task-text";
      text.textContent = task.text;
      text.addEventListener("dblclick", () => enableEdit(text, task));

      const meta = document.createElement("div");
      meta.className = "task-meta";
      const cat = document.createElement("span");
      cat.className = "tag";
      cat.textContent = task.category;
      meta.appendChild(cat);
      const pr = document.createElement("span");
      pr.className = `priority ${task.priority}`;
      const prSymbol = task.priority === "high" ? "!!!" : task.priority === "low" ? "!" : "!!";
      pr.textContent = task.priority === "high"
        ? `${prSymbol} Uu tien cao`
        : task.priority === "low"
          ? `${prSymbol} Uu tien thap`
          : `${prSymbol} Uu tien vua`;
      meta.appendChild(pr);
      const dueBadge = buildDueBadge(task);
      if (dueBadge) meta.appendChild(dueBadge);

      main.appendChild(text);
      main.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "task-actions";

      const pinBtn = document.createElement("button");
      pinBtn.className = "icon-btn";
      pinBtn.textContent = "P";
      pinBtn.title = "Ghim";
      pinBtn.classList.toggle("active", task.pinned);
      pinBtn.onclick = () => {
        task.pinned = !task.pinned;
        saveSoon();
        render();
      };

      const color = document.createElement("input");
      color.type = "color";
      color.value = task.color;
      color.className = "color-picker";
      color.title = "Doi mau";
      color.onchange = () => {
        task.color = color.value;
        saveSoon();
        render();
      };

      const del = document.createElement("button");
      del.className = "delete-btn";
      del.type = "button";
      del.title = "Xoa viec";
      del.textContent = "x";
      del.onclick = () => {
        const indexInAll = tasks.findIndex((t) => t.id === task.id);
        if (indexInAll === -1) return;
        tasks.splice(indexInAll, 1);
        undoState = { task, index: indexInAll };
        showToast("Da xoa 1 viec.");
        saveSoon();
        render();
      };

      actions.appendChild(pinBtn);
      actions.appendChild(color);
      actions.appendChild(del);

      li.appendChild(checkbox);
      li.appendChild(main);
      li.appendChild(actions);

      li.addEventListener("dragstart", () => {
        li.classList.add("dragging");
        uiState.dragGroup = li.dataset.pinned;
      });

      li.addEventListener("dragend", () => {
        li.classList.remove("dragging");
        uiState.dragGroup = null;

        const newOrder = [...list.querySelectorAll(".task-item")].map((item) => item.dataset.id);
        if (newOrder.length) {
          tasks = reorderSubset(tasks, uiState.displayIds, newOrder);
          saveSoon();
          render();
        }
      });

      list.appendChild(li);
    });

    const anyVisible = display.length > 0;
    emptyState.style.display = anyVisible ? "none" : "block";
    emptyState.textContent = tasks.length ? "Khong tim thay viec phu hop." : "Chua co viec nao. Them mot viec de bat dau.";
    updateStats();
  }

  function buildDueBadge(task) {
    if (!task.dueAt) return null;
    const dueTime = new Date(task.dueAt).getTime();
    if (Number.isNaN(dueTime)) return null;
    const now = Date.now();
    const badge = document.createElement("span");
    badge.className = "badge";
    const diff = dueTime - now;
    if (!task.done && diff < 0) {
      badge.classList.add("overdue");
      badge.textContent = `Qua han ${formatDate(task.dueAt)}`;
    } else if (!task.done && diff < 24 * 60 * 60 * 1000) {
      badge.classList.add("soon");
      badge.textContent = `Sap den han ${formatDate(task.dueAt)}`;
    } else {
      badge.textContent = `Han ${formatDate(task.dueAt)}`;
    }
    return badge;
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString([], { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
  }

  function updateStats() {
    const total = tasks.length;
    const done = tasks.filter((t) => t.done).length;
    const pending = total - done;
    const overdue = tasks.filter((t) => !t.done && t.dueAt && new Date(t.dueAt).getTime() < Date.now()).length;
    stats.textContent = `Tong ${total} | Dang lam ${pending} | Hoan thanh ${done} | Qua han ${overdue}`;
  }

  function enableEdit(textEl, task) {
    textEl.contentEditable = "true";
    textEl.focus();
    document.execCommand("selectAll", false, null);
    const onBlur = () => {
      textEl.contentEditable = "false";
      const updated = textEl.textContent.trim();
      if (!updated) {
        textEl.textContent = task.text;
      } else if (updated !== task.text) {
        task.text = updated;
        saveSoon();
      }
      textEl.removeEventListener("blur", onBlur);
    };
    textEl.addEventListener("blur", onBlur);
    textEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        textEl.blur();
      }
    }, { once: true });
  }

  function getDragAfterElement(container, y, group) {
    const items = [...container.querySelectorAll(".task-item:not(.dragging)")].filter(
      (item) => item.dataset.pinned === group
    );
    return items.reduce((closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        return { offset, element: child };
      }
      return closest;
    }, { offset: Number.NEGATIVE_INFINITY }).element;
  }

  function reorderSubset(all, subsetOld, subsetNew) {
    const subsetSet = new Set(subsetOld);
    const newItems = subsetNew
      .map((id) => all.find((t) => t.id === id))
      .filter(Boolean);
    let idx = 0;
    return all.map((item) => (subsetSet.has(item.id) ? newItems[idx++] : item));
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace("#", "");
    if (clean.length !== 6) return "rgba(245, 158, 11, 0.18)";
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function showToast(message) {
    toastText.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      undoState = null;
      hideToast();
    }, 5000);
  }

  function hideToast() {
    toast.classList.remove("show");
  }

  function exportData() {
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks,
      settings
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    link.href = url;
    link.download = `todo-backup-${stamp}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (Array.isArray(data.tasks)) tasks = data.tasks.map(normalizeTask);
        if (data.settings) settings = { ...getDefaultSettings(), ...data.settings };
        applySettings();
        refreshCategories();
        renderPalette();
        render();
        saveSoon();
      } catch {
        showToast("Khong doc duoc file JSON.");
      } finally {
        importFile.value = "";
      }
    };
    reader.readAsText(file);
  }
});
