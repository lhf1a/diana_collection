(function () {
  const data = {
    sources: {},
    gifts: []
  };

  const state = {
    owned: new Set(),
    filter: "全部",
    query: "",
    carouselIndex: 0,
    isLoaded: false
  };

  const els = {
    timeline: document.querySelector("#timeline"),
    collectorId: document.querySelector("#collector-id"),
    searchInput: document.querySelector("#search-input"),
    ownedCount: document.querySelector("#owned-count"),
    totalCount: document.querySelector("#total-count"),
    verifiedCount: document.querySelector("#verified-count"),
    resultCount: document.querySelector("#result-count"),
    downloadBtn: document.querySelector("#download-btn"),
    selectAllBtn: document.querySelector("#select-all-btn"),
    clearBtn: document.querySelector("#clear-btn"),
    saveResult: document.querySelector("#save-result"),
    saveStatus: document.querySelector("#save-status"),
    downloadLink: document.querySelector("#download-link"),
    snapshotModal: document.querySelector("#snapshot-modal"),
    snapshotModalClose: document.querySelector("#snapshot-modal-close"),
    modalPreviewImage: document.querySelector("#modal-preview-image"),
    modalDownloadLink: document.querySelector("#modal-download-link"),
    heroCarousel: document.querySelector("#hero-carousel"),
    heroCarouselImage: document.querySelector("#hero-carousel-image"),
    heroCarouselKicker: document.querySelector("#hero-carousel-kicker"),
    heroCarouselTitle: document.querySelector("#hero-carousel-title"),
    heroCarouselCount: document.querySelector("#hero-carousel-count"),
    heroCarouselPrev: document.querySelector("#hero-carousel-prev"),
    heroCarouselNext: document.querySelector("#hero-carousel-next"),
    heroCarouselDots: document.querySelector("#hero-carousel-dots")
  };

  let activeDownloadUrl = "";
  let carouselTimer = 0;
  const imageCache = new Map();

  function normalizeImage(image) {
    if (typeof image === "string") {
      return { src: image, alt: "" };
    }
    if (image && typeof image.src === "string") {
      return {
        src: image.src,
        alt: typeof image.alt === "string" ? image.alt : ""
      };
    }
    return null;
  }

  function normalizeTimelineData(payload) {
    const sources = payload && typeof payload.sources === "object" ? payload.sources : {};
    const nodes = Array.isArray(payload?.nodes) ? payload.nodes : [];
    const gifts = nodes
      .filter((node) => node && node.id && node.sortDate)
      .map((node) => ({
        ...node,
        items: Array.isArray(node.items) ? node.items : [],
        categories: Array.isArray(node.categories) ? node.categories : [node.category].filter(Boolean),
        image: normalizeImage(node.image),
        sourceKeys: Array.isArray(node.sourceKeys) ? node.sourceKeys : []
      }))
      .sort((a, b) => a.sortDate.localeCompare(b.sortDate));

    return { sources, gifts };
  }

  async function loadTimelineData() {
    setControlsDisabled(true);
    renderMessage("资料加载中");

    try {
      const response = await fetch("/api/timeline", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`Timeline API returned ${response.status}`);
      }

      const payload = await response.json();
      const normalized = normalizeTimelineData(payload);
      data.sources = normalized.sources;
      data.gifts = normalized.gifts;
      state.owned = new Set([...state.owned].filter((id) => data.gifts.some((gift) => gift.id === id)));
      state.isLoaded = true;
      setControlsDisabled(false);
      renderHeroCarousel();
      startCarousel();
      render();
    } catch (error) {
      console.error(error);
      state.isLoaded = false;
      setControlsDisabled(true);
      stopCarousel();
      renderHeroCarousel();
      updateCounts();
      renderMessage("资料加载失败，请确认 Express 服务已启动并能访问 /api/timeline。");
    }
  }

  function setControlsDisabled(disabled) {
    els.downloadBtn.disabled = disabled;
    els.selectAllBtn.disabled = disabled;
    els.clearBtn.disabled = disabled;
  }

  function loadCardImage(src) {
    if (!src) return Promise.resolve(null);
    if (!imageCache.has(src)) {
      imageCache.set(src, new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      }));
    }
    return imageCache.get(src);
  }

  function giftCategories(gift) {
    return Array.isArray(gift.categories) && gift.categories.length ? gift.categories : [gift.category].filter(Boolean);
  }

  function carouselGifts() {
    return data.gifts.filter((gift) => gift.image?.src);
  }

  function setCarouselIndex(index, restart) {
    const slides = carouselGifts();
    if (!slides.length) return;
    state.carouselIndex = (index + slides.length) % slides.length;
    renderHeroCarousel();
    if (restart) startCarousel();
  }

  function renderHeroCarousel() {
    if (!els.heroCarousel) return;
    const slides = carouselGifts();
    const hasSlides = slides.length > 0;

    els.heroCarouselPrev.disabled = !hasSlides || slides.length < 2;
    els.heroCarouselNext.disabled = !hasSlides || slides.length < 2;
    els.heroCarouselDots.replaceChildren();

    if (!hasSlides) {
      els.heroCarouselImage.removeAttribute("src");
      els.heroCarouselImage.alt = "";
      els.heroCarouselKicker.textContent = "Timeline images";
      els.heroCarouselTitle.textContent = state.isLoaded ? "暂无礼品图片" : "礼品图片加载中";
      els.heroCarouselCount.textContent = "0 / 0";
      return;
    }

    state.carouselIndex = Math.min(state.carouselIndex, slides.length - 1);
    const current = slides[state.carouselIndex];
    els.heroCarouselImage.src = current.image.src;
    els.heroCarouselImage.alt = current.image.alt || current.title;
    els.heroCarouselKicker.textContent = `${current.date} · ${giftCategories(current).join(" / ")}`;
    els.heroCarouselTitle.textContent = current.title;
    els.heroCarouselCount.textContent = `${state.carouselIndex + 1} / ${slides.length}`;

    slides.forEach((slide, index) => {
      const dot = document.createElement("button");
      dot.className = `hero-carousel-dot${index === state.carouselIndex ? " is-active" : ""}`;
      dot.type = "button";
      dot.setAttribute("aria-label", `查看 ${slide.title}`);
      dot.setAttribute("aria-current", index === state.carouselIndex ? "true" : "false");
      dot.addEventListener("click", () => setCarouselIndex(index, true));
      els.heroCarouselDots.appendChild(dot);
    });
  }

  function stopCarousel() {
    if (carouselTimer) {
      window.clearInterval(carouselTimer);
      carouselTimer = 0;
    }
  }

  function startCarousel() {
    stopCarousel();
    const slides = carouselGifts();
    const shouldReduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isCarouselHovered = els.heroCarousel.matches(":hover");
    const hasCarouselFocus = els.heroCarousel.contains(document.activeElement);
    if (slides.length < 2 || shouldReduceMotion || isCarouselHovered || hasCarouselFocus) return;
    carouselTimer = window.setInterval(() => {
      setCarouselIndex(state.carouselIndex + 1, false);
    }, 4800);
  }

  function visibleGifts() {
    const query = state.query.trim().toLowerCase();
    return data.gifts.filter((gift) => {
      const categories = giftCategories(gift);
      const filterMatch =
        state.filter === "全部" ||
        categories.includes(state.filter) ||
        (state.filter === "待核对" && gift.confidence === "待核");
      if (!filterMatch) return false;
      if (!query) return true;
      const haystack = [
        gift.date,
        gift.window,
        ...categories,
        gift.title,
        gift.confidence,
        gift.image?.alt || "",
        ...gift.items
      ].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }

  function updateCounts() {
    const list = state.isLoaded ? visibleGifts() : [];
    els.totalCount.textContent = data.gifts.length;
    els.ownedCount.textContent = state.owned.size;
    els.verifiedCount.textContent = data.gifts.filter((gift) => gift.confidence !== "待核").length;
    els.resultCount.textContent = state.isLoaded ? `${list.length} 条正在显示` : "";
  }

  function renderMessage(message) {
    els.timeline.replaceChildren();
    const node = document.createElement("div");
    node.className = "timeline-message";
    node.textContent = message;
    els.timeline.appendChild(node);
    updateCounts();
  }

  function render() {
    els.timeline.replaceChildren();
    const list = visibleGifts();
    list.forEach((gift) => els.timeline.appendChild(renderGift(gift)));
    updateCounts();

    if (!list.length) {
      renderMessage("没有匹配的时间线节点。");
    }
  }

  function renderGift(gift) {
    const article = document.createElement("article");
    article.className = `gift-card${gift.image?.src ? " has-image-bg" : ""}${state.owned.has(gift.id) ? " is-owned" : ""}`;
    if (gift.image?.src) {
      article.style.setProperty("--gift-bg-image", `url("${encodeURI(gift.image.src).replace(/"/g, "%22")}")`);
    }

    const dateBlock = document.createElement("div");
    dateBlock.className = "date-block";
    const dateStrong = document.createElement("strong");
    dateStrong.textContent = gift.date;
    const windowText = document.createElement("span");
    windowText.textContent = gift.window;
    dateBlock.append(dateStrong, windowText);

    const body = document.createElement("div");
    body.className = "gift-body";
    const content = document.createElement("div");
    content.className = "gift-content";

    const mediaSlot = document.createElement("figure");
    mediaSlot.className = `gift-media${gift.image ? "" : " is-empty"}`;
    if (gift.image) {
      const img = document.createElement("img");
      img.src = gift.image.src;
      img.alt = gift.image.alt;
      img.loading = "lazy";
      img.decoding = "async";
      mediaSlot.appendChild(img);
    }

    const textWrap = document.createElement("div");
    textWrap.className = "gift-text";

    const header = document.createElement("div");
    header.className = "gift-header";
    const title = document.createElement("h3");
    title.className = "gift-title";
    title.textContent = gift.title;
    const label = document.createElement("label");
    label.className = "own-label";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = state.owned.has(gift.id);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) state.owned.add(gift.id);
      else state.owned.delete(gift.id);
      render();
    });
    const labelText = document.createElement("span");
    labelText.textContent = checkbox.checked ? "已拥有" : "我有这个";
    label.append(checkbox, labelText);
    header.append(title, label);

    const tags = document.createElement("div");
    tags.className = "tag-row";
    giftCategories(gift).forEach((text) => {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = text;
      tags.appendChild(tag);
    });

    const list = document.createElement("ul");
    list.className = "gift-items";
    gift.items.forEach((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      list.appendChild(li);
    });

    textWrap.append(header, tags, list);
    content.append(mediaSlot, textWrap);
    body.append(content);
    article.append(dateBlock, body);
    return article;
  }

  function drawWrapped(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const chars = Array.from(text);
    const lines = [];
    let line = "";
    chars.forEach((char) => {
      const testLine = line + char;
      if (ctx.measureText(testLine).width > maxWidth && line) {
        lines.push(line);
        line = char;
      } else {
        line = testLine;
      }
    });
    if (line) lines.push(line);
    const finalLines = maxLines ? lines.slice(0, maxLines) : lines;
    finalLines.forEach((lineText, index) => {
      const out = maxLines && index === maxLines - 1 && lines.length > maxLines
        ? `${lineText.slice(0, Math.max(0, lineText.length - 1))}…`
        : lineText;
      ctx.fillText(out, x, y + index * lineHeight);
    });
    return finalLines.length * lineHeight;
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function drawImageFit(ctx, img, x, y, width, height, radius) {
    roundedRect(ctx, x, y, width, height, radius);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#f6fbf9";
    ctx.fillRect(x, y, width, height);
    if (img) {
      const sourceWidth = img.naturalWidth || img.width;
      const sourceHeight = img.naturalHeight || img.height;
      if (sourceWidth && sourceHeight) {
        const ratio = Math.min(width / sourceWidth, height / sourceHeight);
        const drawWidth = sourceWidth * ratio;
        const drawHeight = sourceHeight * ratio;
        ctx.drawImage(img, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
      }
    }
    ctx.restore();
    ctx.strokeStyle = "#ead9d2";
    ctx.lineWidth = 2;
    roundedRect(ctx, x, y, width, height, radius);
    ctx.stroke();
  }

  function drawImageCover(ctx, img, x, y, width, height) {
    const sourceWidth = img.naturalWidth || img.width;
    const sourceHeight = img.naturalHeight || img.height;
    if (!sourceWidth || !sourceHeight) return;
    const ratio = Math.max(width / sourceWidth, height / sourceHeight);
    const drawWidth = sourceWidth * ratio;
    const drawHeight = sourceHeight * ratio;
    ctx.drawImage(img, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
  }

  function drawExportCardBackground(ctx, img, x, y, width, height, radius, index) {
    roundedRect(ctx, x, y, width, height, radius);
    ctx.save();
    ctx.clip();

    ctx.fillStyle = index % 2 === 0 ? "#fffaf7" : "#f6fbf9";
    ctx.fillRect(x, y, width, height);

    if (img) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.filter = "blur(18px) saturate(1.5) contrast(0.98)";
      drawImageCover(ctx, img, x - 34, y - 34, width + 68, height + 68);
      ctx.restore();
    }

    const glass = ctx.createLinearGradient(x, y, x + width, y + height);
    glass.addColorStop(0, "rgba(255, 255, 255, 0.68)");
    glass.addColorStop(0.48, "rgba(255, 250, 247, 0.42)");
    glass.addColorStop(1, "rgba(223, 242, 238, 0.48)");
    ctx.fillStyle = glass;
    ctx.fillRect(x, y, width, height);

    const highlight = ctx.createRadialGradient(x + width * 0.16, y + height * 0.2, 0, x + width * 0.16, y + height * 0.2, width * 0.42);
    highlight.addColorStop(0, "rgba(255, 255, 255, 0.5)");
    highlight.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = highlight;
    ctx.fillRect(x, y, width, height);

    const accent = ctx.createRadialGradient(x + width * 0.88, y + height * 0.82, 0, x + width * 0.88, y + height * 0.82, width * 0.36);
    accent.addColorStop(0, "rgba(201, 95, 126, 0.18)");
    accent.addColorStop(1, "rgba(201, 95, 126, 0)");
    ctx.fillStyle = accent;
    ctx.fillRect(x, y, width, height);

    ctx.restore();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
    ctx.lineWidth = 2;
    roundedRect(ctx, x, y, width, height, radius);
    ctx.stroke();
    ctx.strokeStyle = "rgba(234, 217, 210, 0.74)";
    ctx.lineWidth = 1;
    roundedRect(ctx, x + 1, y + 1, width - 2, height - 2, radius - 1);
    ctx.stroke();
  }

  async function generateImage() {
    const selected = data.gifts.filter((gift) => state.owned.has(gift.id));
    const collector = els.collectorId.value.trim() || "未填写 ID";
    const loadedImages = new Map();
    await Promise.all(selected.map(async (gift) => {
      loadedImages.set(gift.id, await loadCardImage(gift.image?.src));
    }));

    const width = 1600;
    const rowHeight = 222;
    const height = 235 + Math.max(selected.length, 1) * rowHeight + 56;
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#fffaf7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);

    ctx.fillStyle = "#fffaf7";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#f9e4eb";
    ctx.fillRect(0, 0, width, 18);
    ctx.fillStyle = "#dff2ee";
    ctx.fillRect(0, 18, width, 10);

    ctx.fillStyle = "#2f2a33";
    ctx.font = "700 54px system-ui, -apple-system, sans-serif";
    ctx.fillText("嘉然线下礼品 Timeline", 90, 92);
    ctx.font = "500 24px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#766f79";
    ctx.fillText(`ID：${collector}`, 92, 136);
    ctx.fillText(`已拥有 ${selected.length} / ${data.gifts.length} · 生成于 ${new Date().toLocaleDateString("zh-CN")}`, 92, 172);

    if (!selected.length) {
      ctx.fillStyle = "#c95f7e";
      ctx.font = "700 34px system-ui, -apple-system, sans-serif";
      ctx.fillText("还没有勾选礼物", 92, 270);
      ctx.fillStyle = "#766f79";
      ctx.font = "500 24px system-ui, -apple-system, sans-serif";
      ctx.fillText("回到页面勾选已有礼品后，再保存时间线图。", 92, 316);
      return canvas;
    }

    const lineX = 145;
    const startY = 245;
    ctx.strokeStyle = "#c95f7e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(lineX, startY - 22);
    ctx.lineTo(lineX, startY + rowHeight * selected.length - 80);
    ctx.stroke();

    selected.forEach((gift, index) => {
      const y = startY + index * rowHeight;
      const cardImage = loadedImages.get(gift.id);
      drawExportCardBackground(ctx, cardImage, 190, y - 58, 1260, 162, 14, index);

      ctx.fillStyle = gift.confidence === "待核" ? "#b88934" : "#2f7772";
      ctx.beginPath();
      ctx.arc(lineX, y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(lineX, y, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#9d3f60";
      ctx.font = "800 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(gift.date, 220, y - 4);
      ctx.fillStyle = "#766f79";
      ctx.font = "600 18px system-ui, -apple-system, sans-serif";
      drawWrapped(ctx, gift.window, 220, y + 24, 180, 24, 2);

      drawImageFit(ctx, cardImage, 430, y - 36, 184, 116, 12);

      ctx.fillStyle = "#2f2a33";
      ctx.font = "800 28px system-ui, -apple-system, sans-serif";
      drawWrapped(ctx, gift.title, 645, y - 14, 740, 34, 2);
      ctx.fillStyle = "#766f79";
      ctx.font = "500 20px system-ui, -apple-system, sans-serif";
      drawWrapped(ctx, gift.items.join(" / "), 645, y + 44, 740, 28, 2);
    });
    return canvas;
  }

  function openSnapshotModal() {
    els.snapshotModal.hidden = false;
    document.body.classList.add("modal-open");
    els.snapshotModalClose.focus();
  }

  function closeSnapshotModal() {
    els.snapshotModal.hidden = true;
    document.body.classList.remove("modal-open");
  }

  async function downloadImage() {
    if (!state.isLoaded) {
      els.saveResult.hidden = false;
      els.saveStatus.textContent = "资料还在加载，请稍后再试";
      return;
    }

    els.downloadBtn.disabled = true;
    els.saveResult.hidden = false;
    els.saveStatus.textContent = "正在生成截图";
    try {
      const canvas = await generateImage();
      const slug = (els.collectorId.value.trim() || "diana").replace(/[^\w\u4e00-\u9fa5-]+/g, "-").slice(0, 32);
      const filename = `diana-gifts-timeline-${slug}.png`;
      const dataUrl = canvas.toDataURL("image/png");

      els.modalPreviewImage.src = dataUrl;
      els.modalDownloadLink.href = dataUrl;
      els.modalDownloadLink.download = filename;
      els.saveResult.hidden = false;
      els.saveStatus.textContent = "截图已生成，已打开预览";
      els.downloadLink.href = dataUrl;
      els.downloadLink.download = filename;
      els.downloadLink.textContent = "下载 PNG";
      openSnapshotModal();

      canvas.toBlob((blob) => {
        if (!blob) {
          els.downloadBtn.disabled = false;
          return;
        }
        if (activeDownloadUrl) {
          URL.revokeObjectURL(activeDownloadUrl);
        }
        activeDownloadUrl = URL.createObjectURL(blob);
        els.downloadLink.href = activeDownloadUrl;
        els.downloadLink.download = filename;
        els.modalDownloadLink.href = activeDownloadUrl;
        els.modalDownloadLink.download = filename;
        els.saveStatus.textContent = "截图已准备好";
        els.downloadBtn.disabled = false;
      }, "image/png");
    } catch (error) {
      console.error(error);
      els.saveStatus.textContent = "截图生成失败，请重试";
      els.downloadBtn.disabled = false;
    }
  }

  window.addEventListener("beforeunload", () => {
    stopCarousel();
    if (activeDownloadUrl) {
      URL.revokeObjectURL(activeDownloadUrl);
    }
  });

  document.querySelectorAll(".filter-chip").forEach((button) => {
    button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      document.querySelectorAll(".filter-chip").forEach((item) => item.classList.toggle("is-active", item === button));
      if (state.isLoaded) render();
    });
  });

  els.searchInput.addEventListener("input", () => {
    state.query = els.searchInput.value;
    if (state.isLoaded) render();
  });

  els.selectAllBtn.addEventListener("click", () => {
    data.gifts.filter((gift) => gift.confidence !== "待核").forEach((gift) => state.owned.add(gift.id));
    render();
  });

  els.clearBtn.addEventListener("click", () => {
    state.owned.clear();
    render();
  });

  els.downloadBtn.addEventListener("click", downloadImage);
  els.snapshotModalClose.addEventListener("click", closeSnapshotModal);
  els.snapshotModal.addEventListener("click", (event) => {
    if (event.target === els.snapshotModal) {
      closeSnapshotModal();
    }
  });
  els.heroCarouselPrev.addEventListener("click", () => setCarouselIndex(state.carouselIndex - 1, true));
  els.heroCarouselNext.addEventListener("click", () => setCarouselIndex(state.carouselIndex + 1, true));
  els.heroCarousel.addEventListener("mouseenter", stopCarousel);
  els.heroCarousel.addEventListener("mouseleave", startCarousel);
  els.heroCarousel.addEventListener("focusin", stopCarousel);
  els.heroCarousel.addEventListener("focusout", startCarousel);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.snapshotModal.hidden) {
      closeSnapshotModal();
    }
  });

  loadTimelineData();
})();
