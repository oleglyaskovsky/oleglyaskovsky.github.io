/* ============================================================
   stamp.js: дата й час біля категорій на робочих сторінках.
   Оновлює всі <time data-stamp>, щоб скриншот завжди містив
   актуальну дату, навіть якщо сторінка довго відкрита.
   ============================================================ */
(function () {
    function pad(n) { return String(n).padStart(2, '0'); }

    function refreshStamps() {
        var now = new Date();
        var text = pad(now.getDate()) + '.' + pad(now.getMonth() + 1) + '.' + now.getFullYear() +
                   ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());

        document.querySelectorAll('[data-stamp]').forEach(function (el) {
            el.textContent = text;
            el.setAttribute('datetime', now.toISOString());
        });
    }

    window.refreshStamps = refreshStamps;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', refreshStamps, { once: true });
    } else {
        refreshStamps();
    }

    // Оновлюємо, щоб час не «застигав», якщо сторінку не перезавантажували.
    setInterval(refreshStamps, 30000);
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) refreshStamps();
    });
})();
