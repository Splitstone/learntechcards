import {
  categories, dishCount, grade, isActive, label, normalize, portion, QuizEngine,
  quickLength, recordAnswer, restoreProgress, searchDishes, shuffled, title, weight
} from "./model.js";
import {PhotoViewer} from "./viewer.js";

const screen = document.querySelector("#screen");
const actions = document.querySelector("#actions");
const theme = document.querySelector("#theme");
const tabs = document.querySelector(".tabs");
const appPath = new URL(".", location.href).pathname;
const viewer = new PhotoViewer(document.querySelector("#viewer"), () => history.back());
let dishes = [];
let byId;
let engine;
let progress;
let route = {tab: "catalog"};
let query = "";
let category = "Все";
let studyHome = true;
let questionCache;
let catalogScroll = 0;
let quizScroll = 0;

const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function read(key) {
  try { return JSON.parse(localStorage.getItem("learntk:" + appPath + key)); }
  catch { return null; }
}

function save(key, value) {
  try { localStorage.setItem("learntk:" + appPath + key, JSON.stringify(value)); }
  catch { /* The active tab is still usable when storage is unavailable. */ }
}

function changeTheme(appearance) {
  const selected = ["system", "light", "dark"].includes(appearance) ? appearance : "system";
  theme.value = selected;
  document.documentElement.dataset.theme = selected;
  save("theme", selected);
}
changeTheme(read("theme"));
theme.addEventListener("change", () => changeTheme(theme.value));

function photo(dish, inQuiz = false) {
  return `<button type="button" class="photo-preview ${inQuiz ? "quiz-photo" : ""}" data-action="photo" data-id="${dish.id}"
      aria-label="Увеличить фото блюда «${escapeHTML(title(dish))}»">
    <img alt="" src="./assets/${escapeHTML(dish.photo)}">
    <span class="photo-expand" aria-hidden="true">⊞</span>
  </button>`;
}

function catalogView() {
  screen.innerHTML = `<div class="inner stack">
    <div class="horizontal"><h1>Каталог блюд</h1><p class="small muted">Октябрь 2026</p></div>
    <div class="search card">
      <span class="search-icon" aria-hidden="true"></span>
      <label class="sr-only" for="query">Название блюда</label>
      <input id="query" type="search" enterkeyhint="search" autocomplete="off" placeholder="Название блюда" value="${escapeHTML(query)}">
      <button type="button" class="clear" data-action="clear" aria-label="Очистить поиск">×</button>
    </div>
    <div class="chips" aria-label="Категории блюд">
      ${categories.map(item => `<button type="button" class="chip" data-category="${item}">${item}</button>`).join("")}
    </div>
    <div class="horizontal small"><p id="count" class="muted" role="status"></p>
      <button type="button" class="quiet" data-action="reset">Сбросить</button>
    </div>
    <div id="results"></div>
  </div>`;
  updateCatalog();
}

function updateCatalog() {
  const found = searchDishes(dishes, query, category);
  screen.querySelector("#count").textContent = dishCount(found.length);
  screen.querySelector('[data-action="clear"]').hidden = !query;
  screen.querySelector('[data-action="reset"]').hidden = !query && category === "Все";
  for (const chip of screen.querySelectorAll("[data-category]")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.category === category));
  }
  screen.querySelector("#results").innerHTML = found.length ? `<div class="grid">
      ${found.map(dish => `<button type="button" class="tile card" data-action="dish" data-id="${dish.id}">
        <img src="./assets/${escapeHTML(dish.photo)}" alt="" loading="lazy" decoding="async">
        <span class="tile-text"><span class="tile-tag">${escapeHTML(label(dish))}</span>
        <strong class="tile-title">${escapeHTML(dish.title)}</strong></span>
      </button>`).join("")}
    </div>` : `<div class="empty stack"><h2>Блюда не найдены</h2>
      <p class="muted">Попробуйте другое название или категорию.</p></div>`;
}

function dishView(dish) {
  const yieldText = portion(dish);
  const method = [dish.technology, dish.serving].filter(Boolean).map(text => "<p>" + escapeHTML(text) + "</p>").join("");
  screen.innerHTML = `<div class="inner detail stack">
    <div><button type="button" class="quiet" data-action="back">Назад</button></div>
    <div class="compact"><p class="small accent">${escapeHTML(label(dish))}</p><h1>${escapeHTML(dish.title)}</h1></div>
    ${photo(dish)}
    <section class="recipe card inset compact">
      <h2>Состав</h2>
      ${yieldText ? `<p class="small accent">${escapeHTML(yieldText)}</p>` : ""}
      <ul class="ingredients">${dish.ingredients.map(ingredient => `<li><span>${escapeHTML(ingredient.name)}</span>
        <span class="small weight">${escapeHTML(weight(ingredient))}</span></li>`).join("")}</ul>
    </section>
    ${method ? `<details class="recipe card inset"><summary>Технология приготовления</summary>${method}</details>` : ""}
  </div>`;
}

function button(name, action, secondary = false, disabled = false) {
  return `<button type="button" class="button${secondary ? " secondary" : ""}" data-action="${action}"
    ${disabled ? " disabled" : ""}>${escapeHTML(name)}</button>`;
}

function dashboard() {
  const attempt = progress.attempt;
  const inProgress = isActive(attempt);
  const size = dishes.length;
  screen.innerHTML = `<div class="inner quiz stack">
    <h1>Состав блюд</h1>
    <section class="hero stack">
      <h2>Освоено ${progress.learned.length} из ${size}</h2>
      <progress max="${Math.max(size, 1)}" value="${progress.learned.length}" aria-label="Освоенные блюда"></progress>
      <p>Отметьте все основные ингредиенты блюда. Зелень учитывается.</p>
    </section>
    ${inProgress ? `<div class="compact">
      ${button("Продолжить тест · " + attempt.answers.length + " из " + attempt.ids.length, "resume")}
      ${button("Завершить попытку", "finish", true)}
    </div>` : `<div class="compact">
      ${button("Все блюда · " + size, "all")}
      ${button("Быстрый тест · " + Math.min(size, quickLength), "quick", true)}
      ${progress.mistakes.length ? button("Повторить ошибки · " + progress.mistakes.length, "retry", true) : ""}
      ${attempt ? button("Последний результат", "resume", true) : ""}
    </div>`}
  </div>`;
}

function currentQuestion() {
  const attempt = progress.attempt;
  const index = attempt.answers.length - (attempt.reviewing ? 1 : 0);
  const id = attempt.ids[index];
  if (!questionCache || questionCache.dish.id !== id || questionCache.seed !== attempt.seed) {
    questionCache = {...engine.question(byId.get(id), attempt.seed), seed: attempt.seed};
  }
  return {index, question: questionCache};
}

function questionView(attempt) {
  const {index, question} = currentQuestion();
  const selection = attempt.reviewing ? attempt.answers[index] : attempt.draft;
  screen.innerHTML = `<div class="inner quiz stack">
    <div class="horizontal small"><p class="accent">Блюдо ${index + 1} из ${attempt.ids.length}</p>
      <button type="button" class="quiet" data-action="study-home">К выбору теста</button></div>
    <progress max="${attempt.ids.length}" value="${index + 1}" aria-label="Ход теста"></progress>
    <h1>${escapeHTML(title(question.dish))}</h1>
    ${attempt.reviewing ? photo(question.dish, true) : ""}
    <p class="muted">${attempt.reviewing ? "Основные ингредиенты отмечены галочками." : "Отметьте все основные ингредиенты."}</p>
    <div class="compact" role="group" aria-label="Ингредиенты">
      ${question.options.map((option, position) => {
    const selected = selection.includes(option);
    if (!attempt.reviewing) {
      return `<button type="button" role="checkbox" class="option" aria-checked="${selected}" data-action="choose" data-index="${position}">
        <span class="check" aria-hidden="true">${selected ? "✓" : ""}</span><span>${escapeHTML(option)}</span></button>`;
    }
    const correct = question.required.includes(option);
    const extra = selected && !correct;
    const note = correct && !selected ? " · пропущено" : extra ? " · лишнее" : "";
    return `<div class="option ${correct ? "right" : extra ? "wrong" : ""}">
      <span class="check" aria-hidden="true">${correct ? "✓" : extra ? "×" : ""}</span>
      <span>${escapeHTML(option + note)}</span></div>`;
  }).join("")}
    </div>
  </div>`;
  actions.hidden = false;
  if (attempt.reviewing) {
    const correct = grade(question.required, selection).correct;
    actions.innerHTML = `<div class="actions-inner">
      <p class="small ${correct ? "positive" : "accent"}" role="status">${correct ? "Состав выбран верно" : "Сверьте пропущенные и лишние ингредиенты"}</p>
      ${button(index + 1 === attempt.ids.length ? "Посмотреть результат" : "Следующее блюдо", "next")}
    </div>`;
  } else {
    actions.innerHTML = `<div class="actions-inner"><p id="selection" class="small muted" aria-live="polite"></p>
      ${button("Проверить состав", "submit", false, !attempt.draft.length)}</div>`;
    updateSelection(attempt);
  }
}

function updateSelection(attempt) {
  actions.querySelector("#selection").textContent = "Отмечено " + attempt.draft.length;
  actions.querySelector('[data-action="submit"]').disabled = !attempt.draft.length;
}

function errors(attempt) {
  return attempt.answers.flatMap((answer, index) => {
    const dish = byId.get(attempt.ids[index]);
    const comparison = grade(engine.ingredients(dish), answer);
    return comparison.correct ? [] : [{dish, ...comparison}];
  });
}

function resultsView(attempt) {
  const wrong = errors(attempt);
  screen.innerHTML = `<div class="inner quiz stack">
    <h1>Результат теста</h1>
    <section class="hero compact"><h2>${attempt.answers.length - wrong.length} из ${attempt.answers.length}</h2>
    <p>Блюда с полностью верным составом</p></section>
    ${wrong.length ? button("Повторить ошибки · " + wrong.length, "retry-attempt") : ""}
    ${button("К выбору теста", "study-home", true)}
    ${wrong.length ? `<h2>Разбор ошибок</h2>${wrong.map(({dish, missing, extra}) => `<section class="card inset compact">
      <strong>${escapeHTML(title(dish))}</strong>
      ${missing.length ? `<p class="small muted">${escapeHTML("Пропущено · " + missing.join(", "))}</p>` : ""}
      ${extra.length ? `<p class="small accent">${escapeHTML("Лишнее · " + extra.join(", "))}</p>` : ""}
      <button type="button" class="quiet" data-action="dish" data-id="${dish.id}">Открыть техкарту</button>
    </section>`).join("")}` : ""}
  </div>`;
}

function render(scrollPosition = 0) {
  actions.hidden = true;
  for (const button of tabs.querySelectorAll("[data-tab]")) {
    if (button.dataset.tab === route.tab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  const dish = byId.get(route.dish);
  if (dish) dishView(dish);
  else if (route.tab === "catalog") catalogView();
  else if (studyHome || !progress.attempt) dashboard();
  else if (isActive(progress.attempt)) questionView(progress.attempt);
  else resultsView(progress.attempt);
  screen.scrollTop = scrollPosition;
}

function setRoute(next, push = true) {
  const changed = route.tab !== next.tab || route.dish !== next.dish;
  if (push) history.pushState({learntk: next}, "");
  if (changed && !route.dish) {
    if (route.tab === "catalog") catalogScroll = screen.scrollTop;
    else quizScroll = screen.scrollTop;
  }
  route = next;
  if (changed) {
    render(route.dish ? 0 : route.tab === "catalog" ? catalogScroll : quizScroll);
    screen.focus({preventScroll: true});
  }
  const imageDish = byId.get(route.image);
  if (imageDish) viewer.open(imageDish);
  else viewer.close();
}

function start(ids, limit = ids.length) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  progress.attempt = {ids: shuffled(ids, seed).slice(0, limit), seed, answers: [], draft: [], reviewing: false};
  studyHome = false;
  save("progress", progress);
  render();
}

function act(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  const attempt = progress.attempt;
  switch (action) {
    case "clear":
    case "reset": {
      query = "";
      if (action === "reset") category = "Все";
      const input = screen.querySelector("#query");
      input.value = "";
      if (action === "clear") input.focus();
      updateCatalog();
      return;
    }
    case "dish": setRoute({tab: route.tab, dish: id}); return;
    case "back": history.back(); return;
    case "photo": setRoute({...route, image: id}); return;
    case "all": start(dishes.map(dish => dish.id)); return;
    case "quick": start(dishes.map(dish => dish.id), quickLength); return;
    case "retry": start(progress.mistakes); return;
    case "retry-attempt": start(errors(attempt).map(item => item.dish.id)); return;
    case "resume": studyHome = false; break;
    case "study-home": studyHome = true; break;
    case "finish":
      if (!confirm("Завершить текущую попытку? Ответы на пройденные вопросы сохранятся.")) return;
      if (attempt.answers.length) {
        attempt.ids = attempt.ids.slice(0, attempt.answers.length);
        attempt.reviewing = false;
        attempt.draft = [];
      } else {
        progress.attempt = null;
      }
      studyHome = !progress.attempt;
      break;
    case "choose": {
      const choice = currentQuestion().question.options[Number(button.dataset.index)];
      const selected = !attempt.draft.includes(choice);
      attempt.draft = selected ? [...attempt.draft, choice] : attempt.draft.filter(item => item !== choice);
      button.setAttribute("aria-checked", String(selected));
      button.querySelector(".check").textContent = selected ? "✓" : "";
      updateSelection(attempt);
      save("progress", progress);
      return;
    }
    case "submit": recordAnswer(progress, currentQuestion().question); break;
    case "next": attempt.reviewing = false; break;
    default: return;
  }
  save("progress", progress);
  render();
  screen.focus({preventScroll: true});
}

async function prepareOffline() {
  const state = document.querySelector("#offline-state");
  if (!("serviceWorker" in navigator)) {
    if (!window.isSecureContext) {
      state.textContent = "Для офлайна нужен HTTPS";
      state.hidden = false;
    }
    return;
  }
  state.textContent = "Готовим офлайн-копию…";
  state.hidden = false;
  try {
    const registration = await navigator.serviceWorker.register("./sw.js");
    const installing = registration.installing;
    installing?.addEventListener("statechange", () => {
      if (installing.state === "redundant" && !registration.active) {
        state.textContent = "Офлайн-копия недоступна";
      }
    });
    await navigator.serviceWorker.ready;
    state.textContent = "Готово офлайн";
  } catch {
    state.textContent = "Офлайн-копия недоступна";
  }
}

async function initialize() {
  try {
    const response = await fetch("./assets/dishes.json");
    if (!response.ok) throw new Error("Catalog request failed");
    dishes = (await response.json()).map(dish => ({...dish, searchName: normalize(title(dish))}));
    byId = new Map(dishes.map(dish => [dish.id, dish]));
    engine = new QuizEngine(dishes);
    progress = restoreProgress(read("progress"), byId);
  } catch {
    screen.innerHTML = '<div class="inner stack"><h1>Техкарты</h1><p>Каталог не загрузился. Обновите страницу для повторной попытки.</p></div>';
    return;
  }

  history.replaceState({learntk: route}, "");
  window.addEventListener("popstate", event => setRoute(event.state?.learntk ?? {tab: "catalog"}, false));
  document.querySelector("#home-link").addEventListener("click", event => {
    event.preventDefault();
    if (route.tab !== "catalog" || route.dish) setRoute({tab: "catalog"});
  });
  tabs.addEventListener("click", event => {
    const tab = event.target.closest("[data-tab]")?.dataset.tab;
    if (tab && (route.tab !== tab || route.dish)) setRoute({tab});
  });
  screen.addEventListener("input", event => {
    if (event.target.id === "query") {
      query = event.target.value;
      updateCatalog();
    }
  });
  screen.addEventListener("click", event => {
    const chip = event.target.closest("[data-category]");
    if (chip) {
      category = chip.dataset.category;
      updateCatalog();
      return;
    }
    const action = event.target.closest("[data-action]");
    if (action) act(action);
  });
  actions.addEventListener("click", event => {
    const action = event.target.closest("[data-action]");
    if (action) act(action);
  });
  render();
  prepareOffline();
}

initialize();
