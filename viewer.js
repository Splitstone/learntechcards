function distance(first, second) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

function midpoint(first, second) {
  return {x: (first.x + second.x) / 2, y: (first.y + second.y) / 2};
}

export class PhotoViewer {
  constructor(dialog, onClose) {
    this.dialog = dialog;
    this.stage = dialog.querySelector("#photo-stage");
    this.image = dialog.querySelector("#viewer-image");
    this.title = dialog.querySelector("#viewer-title");
    this.pointers = new Map();
    this.zoom = 1;
    this.x = 0;
    this.y = 0;
    this.previousTap = null;
    this.singleStart = null;
    this.dishId = null;
    this.opener = null;

    this.dialog.addEventListener("cancel", event => {
      event.preventDefault();
      onClose();
    });
    this.dialog.addEventListener("click", event => {
      const action = event.target.closest("[data-zoom]")?.dataset.zoom;
      if (action === "close") onClose();
      if (action === "reset") this.reset();
      if (action === "in") this.scaleBy(1.5);
      if (action === "out") this.scaleBy(1 / 1.5);
    });
    this.stage.addEventListener("pointerdown", event => this.pointerDown(event));
    this.stage.addEventListener("pointermove", event => this.pointerMove(event));
    this.stage.addEventListener("pointerup", event => this.pointerEnd(event, true));
    this.stage.addEventListener("pointercancel", event => this.pointerEnd(event, false));
    this.stage.addEventListener("lostpointercapture", event => this.pointerEnd(event, false));
    this.image.addEventListener("load", () => this.update());
    new ResizeObserver(() => this.update()).observe(this.stage);
  }

  open(dish) {
    if (this.dishId === dish.id && this.dialog.open) return;
    this.dishId = dish.id;
    if (!this.dialog.open) {
      this.opener = document.activeElement;
      this.dialog.showModal();
    }
    this.title.textContent = dish.variant ? dish.title + " (" + dish.variant + ")" : dish.title;
    this.image.alt = "Фото блюда «" + this.title.textContent + "»";
    this.image.src = "./assets/" + dish.photo;
    this.pointers.clear();
    this.previousTap = null;
    this.reset();
  }

  close() {
    if (!this.dialog.open) return;
    this.dialog.close();
    this.dishId = null;
    this.pointers.clear();
    if (this.opener?.isConnected) this.opener.focus({preventScroll: true});
  }

  reset() {
    this.zoom = 1;
    this.x = 0;
    this.y = 0;
    this.update();
  }

  scaleBy(factor, point = null) {
    const zoom = Math.min(5, Math.max(1, this.zoom * factor));
    const ratio = zoom / this.zoom;
    const center = this.stage.getBoundingClientRect();
    const targetX = point ? point.x - center.left - center.width / 2 : 0;
    const targetY = point ? point.y - center.top - center.height / 2 : 0;
    this.x = targetX - (targetX - this.x) * ratio;
    this.y = targetY - (targetY - this.y) * ratio;
    this.zoom = zoom;
    this.update();
  }

  update() {
    if (!this.dialog.open) return;
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    if (this.image.naturalWidth && this.image.naturalHeight && width && height) {
      const fit = Math.min(width / this.image.naturalWidth, height / this.image.naturalHeight);
      const xLimit = Math.max(0, (this.image.naturalWidth * fit * this.zoom - width) / 2);
      const yLimit = Math.max(0, (this.image.naturalHeight * fit * this.zoom - height) / 2);
      this.x = Math.min(xLimit, Math.max(-xLimit, this.x));
      this.y = Math.min(yLimit, Math.max(-yLimit, this.y));
    }
    this.image.style.transform = "translate(-50%, -50%) translate(" + this.x + "px, " + this.y + "px) scale(" + this.zoom + ")";
    this.dialog.querySelector('[data-zoom="out"]').disabled = this.zoom === 1;
    this.dialog.querySelector('[data-zoom="in"]').disabled = this.zoom === 5;
  }

  pointerDown(event) {
    if (event.button !== 0 || this.pointers.size >= 2) return;
    const point = {x: event.clientX, y: event.clientY};
    this.stage.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, point);
    this.singleStart = this.pointers.size === 1 ? {...point, time: event.timeStamp} : null;
  }

  pointerMove(event) {
    if (!this.pointers.has(event.pointerId)) return;
    const before = [...this.pointers.values()];
    const point = {x: event.clientX, y: event.clientY};
    this.pointers.set(event.pointerId, point);
    if (this.singleStart && distance(point, this.singleStart) > 10) this.singleStart = null;
    if (before.length === 2) {
      const after = [...this.pointers.values()];
      const start = midpoint(...before);
      const end = midpoint(...after);
      const span = distance(...before);
      if (span > 0) this.scaleBy(distance(...after) / span, start);
      this.x += end.x - start.x;
      this.y += end.y - start.y;
    } else {
      this.x += point.x - before[0].x;
      this.y += point.y - before[0].y;
    }
    this.update();
  }

  pointerEnd(event, checkTap) {
    if (!this.pointers.delete(event.pointerId)) return;
    if (checkTap && this.singleStart && event.timeStamp - this.singleStart.time < 260) {
      const point = {x: event.clientX, y: event.clientY, time: event.timeStamp};
      if (this.previousTap && point.time - this.previousTap.time < 320 && distance(point, this.previousTap) < 30) {
        if (this.zoom > 1) this.reset();
        else this.scaleBy(2.5, point);
        this.previousTap = null;
      } else {
        this.previousTap = point;
      }
    } else {
      this.previousTap = null;
    }
    this.singleStart = null;
  }
}
