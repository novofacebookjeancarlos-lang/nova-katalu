/* Run against an already running local app:
   MOBILE_AUDIT_ORIGIN=http://127.0.0.1:3000 node tests/ui-mobile-responsive-audit.cjs
   Authenticated routes require MOBILE_AUDIT_STORAGE_STATE pointing to a Playwright storage-state JSON.
   Storefront route can be set with MOBILE_AUDIT_STOREFRONT_PATH=/loja/example.
*/
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");

const origin = process.env.MOBILE_AUDIT_ORIGIN || "http://127.0.0.1:3000";
const output = process.env.MOBILE_AUDIT_OUTPUT || "artifacts/mobile-audit";
const storageState = process.env.MOBILE_AUDIT_STORAGE_STATE;
const storefrontPath = process.env.MOBILE_AUDIT_STOREFRONT_PATH;
const productPath = process.env.MOBILE_AUDIT_PRODUCT_PATH;
const extraRoutes = (process.env.MOBILE_AUDIT_EXTRA_ROUTES || "").split(",").map(route => route.trim()).filter(route => route.startsWith("/"));
const protectedRoutes = new Set(["/painel", "/control", "/conta", "/onboarding"]);
const widths = [320, 360, 375, 390, 414, 430, 768, 1024, 1440];
const routes = ["/", "/acesso", "/confirmar-email", "/recuperar-senha", "/onboarding", "/painel", "/control", "/conta", "/checkout", "/revenda", "/revenda-entrada", "/cookies", "/privacidade", "/privacidade/solicitacoes", "/termos"];
if (storefrontPath) routes.push(storefrontPath);
if (productPath) routes.push(productPath);
for (const route of extraRoutes) if (!routes.includes(route)) routes.push(route);
const failures = [];
const findings = [];

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of widths) {
      const context = await browser.newContext({
        viewport: { width, height: 850 },
        deviceScaleFactor: 1,
        ...(storageState ? { storageState } : {}),
      });
      const page = await context.newPage();
      for (const route of routes) {
        const name = (route.replace(/[^a-z0-9]+/gi, "-") || "home").replace(/^-|-$/g, "");
        try {
          const response = await page.goto(new URL(route, origin).href, { waitUntil: "domcontentloaded", timeout: 30000 });
          await page.waitForTimeout(300);
          const report = await page.evaluate(() => {
            const viewport = document.documentElement.clientWidth;
            const documentWidth = document.documentElement.scrollWidth;
            const offenders = [...document.body.querySelectorAll("*")]
              .filter((el) => {
                const style = getComputedStyle(el);
                if (style.position === "fixed" || style.position === "absolute" || style.display === "none") return false;
                const r = el.getBoundingClientRect();
                return r.width > 0 && (r.right > viewport + 2 || r.left < -2);
              })
              .slice(0, 12)
              .map((el) => ({ tag: el.tagName, className: typeof el.className === "string" ? el.className.slice(0, 100) : "", right: Math.round(el.getBoundingClientRect().right) }));
            const smallTargets = [...document.querySelectorAll("button, a, [role=button]")]
              .filter((el) => {
                const r = el.getBoundingClientRect();
                const s = getComputedStyle(el);
                return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
              })
              .slice(0, 12)
              .map((el) => ({ text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 50), width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height) }));
            return { viewport, documentWidth, offenders, smallTargets, title: document.title, url: location.href };
          });
          const result = { route, width, status: response?.status() || null, ...report };
          findings.push(result);
          const requested = new URL(route, origin);
          const actual = new URL(report.url);
          if (response && response.status() >= 400) {
            failures.push({ route, width, type: "http-error", status: response.status(), url: report.url });
          }
          if (protectedRoutes.has(requested.pathname) && actual.pathname !== requested.pathname) {
            failures.push({ route, width, type: "protected-route-redirect", requested: requested.pathname, actual: actual.pathname });
          }
          if (protectedRoutes.has(requested.pathname) && !storageState) {
            failures.push({ route, width, type: "authentication-not-configured", message: "Protected route cannot be certified without authenticated browser state." });
          }
          if (report.smallTargets.length) {
            failures.push({ route, width, type: "small-touch-targets", targets: report.smallTargets });
          }
          if (report.offenders.length) {
            failures.push({ route, width, type: "elements-outside-viewport", offenders: report.offenders });
          }
          if (report.documentWidth > report.viewport + 2) failures.push({ route, width, type: "horizontal-overflow", ...report });
          await page.screenshot({ path: path.join(output, name + "-" + width + ".png"), fullPage: true });
        } catch (error) {
          failures.push({ route, width, type: "navigation-error", message: String(error) });
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(output, "report.json"), JSON.stringify({ origin, authenticated: Boolean(storageState), findings, failures }, null, 2));
  console.log("Mobile audit: " + findings.length + " route/viewport captures, " + failures.length + " failures.");
  if (failures.length) process.exitCode = 1;
})().catch((error) => { console.error(error); process.exitCode = 1; });
