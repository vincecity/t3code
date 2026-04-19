(function () {
  var key = "t3code:theme";
  var stored = null;
  try {
    stored = localStorage.getItem(key);
  } catch (e) {}
  var theme = stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
  var isDark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (isDark) document.documentElement.classList.add("dark");
  document.documentElement.classList.add("no-transitions");
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      document.documentElement.classList.remove("no-transitions");
    });
  });
})();
