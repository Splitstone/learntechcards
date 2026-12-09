export const categories = ["Все", "Салаты", "Пицца", "Паста", "Горячее", "Супы", "Десерты",
  "Завтраки", "Закуски", "Детское", "Гарниры"];
export const quickLength = 20;

const auxiliary = ["масло", "взбитое масло", "соль", "вода", "сахар", "сахарная пудра",
  "мука", "крахмал", "орегано"];
const collator = new Intl.Collator("ru");
const prefix = /^(?:суммарный\s+выход\s+продукта\s*[:(]?\s*)/iu;

export function normalize(value) {
  return value.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function title(dish) {
  return dish.variant ? dish.title + " (" + dish.variant + ")" : dish.title;
}

export function label(dish) {
  return dish.variant ? dish.category + " · " + dish.variant : dish.category;
}

export function portion(dish) {
  return prefix.test(dish.portion)
    ? dish.portion.replace(prefix, "Выход · ").replace(/\)\s*$/, "")
    : dish.portion;
}

export function weight(ingredient) {
  if (!ingredient.amount) return "—";
  const value = ingredient.amount.replace(/(\d)\.(?=\d)/g, "$1,");
  const unit = ingredient.unit.toLowerCase() === "гр" ? "г" : ingredient.unit;
  return !unit || value.includes(unit) ? value : value + " " + unit;
}

export function dishCount(count) {
  const last = count % 10;
  const tail = count % 100;
  const noun = tail >= 11 && tail <= 14 ? "блюд" : last === 1 ? "блюдо"
    : last >= 2 && last <= 4 ? "блюда" : "блюд";
  return count + " " + noun;
}

export function searchDishes(dishes, query, category) {
  const terms = normalize(query).split(" ");
  return dishes.filter(dish => (category === "Все" || category === dish.category)
    && terms.every(term => dish.searchName.includes(term)));
}

function isMainIngredient(name) {
  const key = normalize(name);
  if (key === "перец" || key.startsWith("перец ")) {
    return key.startsWith("перец болгарск") || key.startsWith("перец сладк");
  }
  return !auxiliary.some(item => key === item || key.startsWith(item + " "));
}

function ingredientKey(name) {
  return normalize(name).replace(/(?:^| )(?:п ф|пф)(?= |$)/g, " ").trim();
}

function product(name, category) {
  const key = ingredientKey(name);
  const simplified = key.replace(/(?:^| )(?:обработан\p{L}*|свеж\p{L}*|очищен\p{L}*|[0-9]+)(?= |$)/gu, " ").trim();
  const parts = (simplified || key).split(/ +/);
  return {name, key, base: parts[0], words: new Set(parts), categories: new Set([category])};
}

function overlaps(candidate, products) {
  return products.some(other => [...candidate.words].every(word => other.words.has(word))
    || [...other.words].every(word => candidate.words.has(word)));
}

export function shuffled(items, seed) {
  const result = Array.from(items);
  let state = seed >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const position = Math.floor(state / 0x100000000 * (i + 1));
    [result[i], result[position]] = [result[position], result[i]];
  }
  return result;
}

function hash(value) {
  let state = 0;
  for (const char of value) state = (Math.imul(state, 31) + char.charCodeAt(0)) >>> 0;
  return state;
}

export class QuizEngine {
  constructor(dishes) {
    this.recipes = new Map();
    this.products = new Map();
    this.byName = new Map();
    this.oilOnly = new Set();
    for (const dish of dishes) {
      const recipe = new Map();
      const keys = new Set(dish.ingredients.map(ingredient => ingredientKey(ingredient.name)));
      if (keys.has("масло зеленое") && !keys.has("соус зеленый")) this.oilOnly.add(dish.id);
      for (const ingredient of dish.ingredients) {
        if (!isMainIngredient(ingredient.name)) continue;
        const item = product(ingredient.name, dish.category);
        if (!recipe.has(item.key)) recipe.set(item.key, item);
        if (this.products.has(item.key)) this.products.get(item.key).categories.add(dish.category);
        else this.products.set(item.key, item);
        this.byName.set(item.name, item);
      }
      this.recipes.set(dish.id, [...recipe.values()]);
    }
  }

  ingredients(dish) {
    return this.recipes.get(dish.id).map(item => item.name);
  }

  question(dish, seed) {
    const recipe = this.recipes.get(dish.id);
    const bases = new Set(recipe.map(item => item.base));
    const required = recipe.map(item => item.name);
    const alternatives = ["Куриный шашлычок", "Куриные палочки с огурцом и кетчупом"].includes(dish.title)
      ? ["Соус сырный", "Соус Крем Чиз п/ф", "Помидоры черри"]
        .map(name => this.byName.get(name)).filter(item => item && !overlaps(item, recipe))
      : [];
    const orderSeed = seed ^ hash(dish.id);
    const candidates = shuffled(this.products.values(), orderSeed)
      .filter(item => !(this.oilOnly.has(dish.id) && item.key === "соус зеленый") && !overlaps(item, recipe))
      .map(item => ({
        item,
        score: (item.categories.has(dish.category) ? 8 : 0) + (bases.has(item.base) ? 4 : 0)
      }))
      .sort((a, b) => b.score - a.score);
    const count = 3 + Math.min(2, Math.floor(required.length / 6));
    for (const {item} of candidates) {
      if (alternatives.length >= count) break;
      if (!overlaps(item, alternatives)) alternatives.push(item);
    }
    return {
      dish,
      required,
      options: shuffled(required.concat(alternatives.map(item => item.name)), orderSeed ^ 0xAD43D760)
    };
  }
}

export function grade(required, selected) {
  const expected = new Set(required);
  const chosen = new Set(selected);
  const missing = required.filter(name => !chosen.has(name));
  const extra = [...chosen].filter(name => !expected.has(name)).sort(collator.compare);
  return {missing, extra, correct: missing.length === 0 && extra.length === 0};
}

export function restoreProgress(serialized, byId) {
  const clean = {learned: [], mistakes: [], attempt: null};
  if (!serialized || typeof serialized !== "object") return clean;
  const known = ids => Array.isArray(ids) ? [...new Set(ids.filter(id => byId.has(id)))] : [];
  clean.learned = known(serialized.learned);
  clean.mistakes = known(serialized.mistakes);
  const attempt = serialized.attempt;
  if (!attempt || !Array.isArray(attempt.ids) || !attempt.ids.length || !Number.isInteger(attempt.seed)
    || known(attempt.ids).length !== attempt.ids.length || !Array.isArray(attempt.answers)
    || attempt.answers.length > attempt.ids.length || (attempt.reviewing && !attempt.answers.length)) return clean;
  const names = items => Array.isArray(items) ? [...new Set(items.filter(name => typeof name === "string"))] : [];
  clean.attempt = {
    ids: attempt.ids,
    seed: attempt.seed,
    answers: attempt.answers.map(names),
    draft: names(attempt.draft),
    reviewing: Boolean(attempt.reviewing)
  };
  return clean;
}

export function isActive(attempt) {
  return Boolean(attempt && (attempt.reviewing || attempt.answers.length < attempt.ids.length));
}

export function recordAnswer(progress, question) {
  const attempt = progress.attempt;
  if (!isActive(attempt) || attempt.reviewing || !attempt.draft.length
    || attempt.ids[attempt.answers.length] !== question.dish.id) return;
  const field = grade(question.required, attempt.draft).correct ? "learned" : "mistakes";
  progress.learned = progress.learned.filter(id => id !== question.dish.id);
  progress.mistakes = progress.mistakes.filter(id => id !== question.dish.id);
  progress[field].push(question.dish.id);
  attempt.answers.push(attempt.draft);
  attempt.draft = [];
  attempt.reviewing = true;
}
