/* ============================================================
   card-shot.js - копіювання блоку .cat у вигляді скриншота PNG
   у буфер обміну (кнопка зі значком фотоапарата біля «Копіювати»).

   Працює без сторонніх бібліотек і в офлайн-версії: блок малюється
   на <canvas> за реальними координатами елементів сторінки, тому
   не потрапляє під обмеження браузерів на <foreignObject> у SVG.
   Кнопки на зображенні не малюються, дата й час оновлюються на
   момент кліку (якщо на сторінці підключено stamp.js).
   ============================================================ */
(function () {
    "use strict";

    var CAM_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
    var svgImgCache = new Map();

    function say(text, ms) {
        if (typeof window.toast === "function") window.toast(text, ms);
        else if (text) alert(text);
    }

    function svgToImage(svgEl, w, h) {
        var clone = svgEl.cloneNode(true);
        var cw = Math.max(1, Math.round(w)), ch = Math.max(1, Math.round(h));
        clone.setAttribute("width", cw);
        clone.setAttribute("height", ch);
        clone.setAttribute("style", "max-width:none;width:" + cw + "px;height:" + ch + "px");
        /* Патерни тканини мають бути всередині картинки, інакше url(#bg-...) у неї не видно */
        var defs = document.getElementById("defs");
        if (defs) {
            var d = document.createElementNS("http://www.w3.org/2000/svg", "defs");
            Array.prototype.forEach.call(defs.children, function (ch) { d.appendChild(ch.cloneNode(true)); });
            clone.insertBefore(d, clone.firstChild);
        }
        var markup = new XMLSerializer().serializeToString(clone);
        if (svgImgCache.has(markup)) return svgImgCache.get(markup);
        var p = new Promise(function (res, rej) {
            var url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
            var img = new Image();
            img.onload = function () { URL.revokeObjectURL(url); res(img); };
            img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("svg load failed")); };
            img.src = url;
        });
        svgImgCache.set(markup, p);
        return p;
    }

    function roundRectPath(ctx, x, y, w, h, r) {
        ctx.beginPath();
        r = Math.max(0, Math.min(r, w / 2, h / 2));
        if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function drawBox(ctx, x, y, w, h, cs) {
        if (w <= 0 || h <= 0) return;
        var bg = cs.backgroundColor, hasBg = bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
        var bw = parseFloat(cs.borderTopWidth) || 0, r = parseFloat(cs.borderTopLeftRadius) || 0;
        if (hasBg) { roundRectPath(ctx, x, y, w, h, r); ctx.fillStyle = bg; ctx.fill(); }
        if (bw > 0) {
            roundRectPath(ctx, x + bw / 2, y + bw / 2, Math.max(0, w - bw), Math.max(0, h - bw), Math.max(0, r - bw / 2));
            ctx.lineWidth = bw;
            ctx.strokeStyle = cs.borderTopColor;
            ctx.stroke();
        }
    }

    /* Точні позиції й переноси тексту беремо з самого браузера (Range.getClientRects):
       так напис поруч із кружечком кольору або іконкою ніколи не налізе на неї. */
    function rangeLineBoxes(node, nowrap) {
        var full = node.nodeValue;
        var range = document.createRange();
        range.selectNodeContents(node);
        var rects = Array.prototype.slice.call(range.getClientRects()).filter(function (r) { return r.height > 0 && (r.width > 0 || !full.trim()); });
        if (!rects.length || nowrap || rects.length === 1) {
            return [{ text: full.replace(/\s+/g, " ").trim(), rect: rects[0] || range.getBoundingClientRect() }];
        }
        var out = [], start = 0;
        for (var li = 0; li < rects.length; li++) {
            var lo = start, hi = full.length;
            while (lo < hi) {
                var mid = Math.ceil((lo + hi) / 2);
                range.setStart(node, start);
                range.setEnd(node, mid);
                var rs = range.getClientRects();
                var last = rs[rs.length - 1];
                if (last && Math.abs(last.top - rects[li].top) < 2) lo = mid;
                else hi = mid - 1;
            }
            range.setStart(node, start);
            range.setEnd(node, full.length);
            var end = lo;
            while (end > start && /\s/.test(full[end - 1])) end--;
            var t = full.slice(start, end).replace(/\s+/g, " ");
            if (t) out.push({ text: t, rect: rects[li] });
            start = lo;
            while (start < full.length && /\s/.test(full[start])) start++;
        }
        return out;
    }

    function setFont(ctx, cs) {
        ctx.font = (cs.fontStyle || "normal") + " " + (cs.fontWeight || "400") + " " + (cs.fontSize || "14px") + " " + (cs.fontFamily || "sans-serif");
    }

    function drawTextLines(ctx, node, cs, cardRect, ox, oy) {
        var t0 = node.nodeValue.replace(/\s+/g, " ").trim();
        if (!t0) return;
        setFont(ctx, cs);
        ctx.fillStyle = cs.color;
        ctx.textBaseline = "alphabetic";
        var align = (cs.textAlign === "center") ? "center" : ((cs.textAlign === "right") ? "right" : "left");
        ctx.textAlign = align;
        var fs = parseFloat(cs.fontSize) || 12;
        var asc = ctx.measureText("Оg").fontBoundingBoxAscent || fs * 0.8;
        var lines = rangeLineBoxes(node, cs.whiteSpace === "nowrap");
        lines.forEach(function (ln) {
            if (!ln.text || !ln.rect) return;
            var rx = ln.rect.left - cardRect.left + ox, rw = ln.rect.width;
            var ry = ln.rect.top - cardRect.top + oy;
            var tx = align === "center" ? rx + rw / 2 : (align === "right" ? rx + rw : rx);
            ctx.fillText(ln.text, tx, ry + asc);
        });
    }

    function drawInputText(ctx, text, x, y, w, h, cs) {
        setFont(ctx, cs);
        ctx.fillStyle = cs.color;
        ctx.textAlign = (cs.textAlign === "center") ? "center" : ((cs.textAlign === "right") ? "right" : "left");
        ctx.textBaseline = "alphabetic";
        var tx = ctx.textAlign === "center" ? x + w / 2 : (ctx.textAlign === "right" ? x + w : x);
        var fs = parseFloat(cs.fontSize) || 12;
        var lh = parseFloat(cs.lineHeight) || h || fs * 1.3;
        var m = ctx.measureText(text);
        var asc = m.fontBoundingBoxAscent || fs * 0.8, desc = m.fontBoundingBoxDescent || fs * 0.2;
        var baseOff = (lh - (asc + desc)) / 2 + asc;
        ctx.fillText(text, tx, y + baseOff);
    }

    async function paintNode(ctx, el, cardRect, ox, oy) {
        if (el.tagName === "BUTTON") return; // кнопки «Копіювати» та фотоапарат на скриншоті не малюємо
        var cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") return;
        var r = el.getBoundingClientRect();
        var x = r.left - cardRect.left + ox, y = r.top - cardRect.top + oy, w = r.width, h = r.height;
        drawBox(ctx, x, y, w, h, cs);
        if (el.tagName.toLowerCase() === "svg") {
            var img = await svgToImage(el, w, h);
            ctx.drawImage(img, x, y, w, h);
            return;
        }
        var bl = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0);
        var br = (parseFloat(cs.borderRightWidth) || 0) + (parseFloat(cs.paddingRight) || 0);
        var bt = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0);
        var bb = (parseFloat(cs.borderBottomWidth) || 0) + (parseFloat(cs.paddingBottom) || 0);
        if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
            /* Поле власної назви категорії: малюємо введений текст (або placeholder) */
            var val = el.value || el.placeholder || "";
            if (val) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(x + bl, y + bt, Math.max(0, w - bl - br), Math.max(0, h - bt - bb));
                ctx.clip();
                if (!el.value) ctx.globalAlpha = 0.55;
                drawInputText(ctx, val, x + bl, y + bt, Math.max(0, w - bl - br), Math.max(0, h - bt - bb), cs);
                ctx.restore();
            }
            return;
        }
        for (var i = 0; i < el.childNodes.length; i++) {
            var node = el.childNodes[i];
            if (node.nodeType === Node.TEXT_NODE) {
                drawTextLines(ctx, node, cs, cardRect, ox, oy);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                await paintNode(ctx, node, cardRect, ox, oy);
            }
        }
    }

    async function renderCardPNG(card) {
        if (window.refreshStamps) window.refreshStamps();
        /* Гарантуємо, що шрифти сторінки завантажені перед малюванням тексту на canvas */
        if (document.fonts && document.fonts.load) {
            try {
                await Promise.all([
                    document.fonts.load('400 16px "Medeo Sans"'),
                    document.fonts.load('600 16px "Medeo Sans"'),
                    document.fonts.load('700 16px "Medeo Sans"'),
                    document.fonts.load('400 12px "Medeo Mono"')
                ]);
            } catch (e) {}
            try { await document.fonts.ready; } catch (e) {}
        }
        var rect = card.getBoundingClientRect(), PAD = 12, scale = 2;
        var W = rect.width, H = rect.height;
        var bg = getComputedStyle(document.body).backgroundColor || "#090c12";
        var canvas = document.createElement("canvas");
        canvas.width = Math.round((W + PAD * 2) * scale);
        canvas.height = Math.round((H + PAD * 2) * scale);
        var ctx = canvas.getContext("2d");
        ctx.scale(scale, scale);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W + PAD * 2, H + PAD * 2);
        await paintNode(ctx, card, rect, PAD, PAD);
        var blob = await new Promise(function (res) { canvas.toBlob(res, "image/png"); });
        if (!blob) throw new Error("toBlob failed");
        return blob;
    }

    function savePng(blob, name) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name || "skrinshot.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    }

    async function copyBlock(btn, fileName) {
        var card = btn && btn.closest(".cat");
        if (!card) return;
        btn.disabled = true;
        try {
            if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== "undefined") {
                /* Передаємо Promise у ClipboardItem одразу під час кліку — так зберігається дозвіл браузера */
                var pngP = renderCardPNG(card);
                pngP.catch(function () {});
                try {
                    await navigator.clipboard.write([new ClipboardItem({ "image/png": pngP })]);
                    say("Скриншот скопійовано ✓");
                    return;
                } catch (e) {}
                try {
                    await navigator.clipboard.write([new ClipboardItem({ "image/png": await pngP })]);
                    say("Скриншот скопійовано ✓");
                    return;
                } catch (e) {}
                try {
                    savePng(await pngP, fileName);
                    say("Браузер не дав скопіювати картинку — скриншот збережено файлом", 3600);
                    return;
                } catch (e) {}
            } else {
                try {
                    savePng(await renderCardPNG(card), fileName);
                    say("Браузер не підтримує картинки в буфері — скриншот збережено файлом", 3600);
                    return;
                } catch (e) {}
            }
            say("Не вдалося зробити скриншот", 2600);
        } finally {
            btn.disabled = false;
        }
    }

    window.CardShot = { icon: CAM_ICON, copyBlock: copyBlock };
})();
