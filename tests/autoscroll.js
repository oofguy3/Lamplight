/* Auto-scroll (Auto in app.js): on a phone the text has the screen to itself (the strip steps away) and the pill sits
   low in the corner; it glides a screen pixel a frame (the page scrolls whole pixels, a transform carries the rest);
   it comes in gently; the pill can be made small (play / pause and the way back) and stays so; slower and faster keep
   going while held; a finger that moves the text hands it back a moment after it lifts, a tap pauses for good, as does
   the wheel; Stop brings the strip back.   NODE_PATH=$(npm root -g) node tests/autoscroll.js */
const { serve, browser, newPage, openFixture, makeReport } = require("./lib");

(async () => {
  const { server, url } = await serve();
  const b = await browser();
  const R = makeReport();
  const guard = async (name, fn) => { try { await fn(); } catch (err){ R.check(name + " (exception)", false, String(err).split("\n")[0]); console.log(err.stack); } };
  const QUIET = () => { try { localStorage.setItem("ll_tips", "seen"); localStorage.setItem("ll_tip_doc", "1"); localStorage.setItem("ll_dictmode", "hold"); } catch(_){} };
  const st = (page) => page.evaluate(() => { const A = window.__ll.Auto, bar = document.getElementById("autoBar"), r = bar.getBoundingClientRect();
    return { on: A.isOn(), paused: A.isPaused(), why: A.why(), min: A.isMin(), w: Math.round(r.width), bottom: Math.round(r.bottom), away: document.body.classList.contains("strip-away"),
      shift: A.shift(), transform: document.getElementById("docView").style.transform, mult: A.mult() }; });

  await guard("phone", async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    await ctx.addInitScript(QUIET);
    const page = await newPage(ctx, url);
    await openFixture(page, "sample.md");
    await page.evaluate(() => window.__ll.Auto.start());
    /* the first quarter second comes in gently */
    const early = await page.evaluate(() => new Promise((res) => { const y0 = scrollY, t0 = performance.now(); setTimeout(() => res({ moved: scrollY + window.__ll.Auto.shift() - y0, full: window.__ll.Auto.pxPerSec() * (performance.now() - t0) / 1000 }), 250); }));
    R.check("it comes in gently: in the first quarter second it moves well under its full pace", early.moved < early.full * 0.4, JSON.stringify(early));
    await page.waitForTimeout(1200);
    const s1 = await st(page);
    R.check("a phone: the strip steps away and the pill sits low in the corner", s1.on && s1.away && s1.bottom >= 844 - 20 && s1.bottom <= 844, JSON.stringify(s1));
    const frames = await page.evaluate(() => new Promise((res) => { const out = []; let n = 0; (function f(){ out.push(scrollY + window.__ll.Auto.shift()); if (++n < 30) requestAnimationFrame(f); else res(out); })(); }));
    const steps = frames.slice(1).map((v, i) => +(v - frames[i]).toFixed(3)), frac = frames.filter((v) => Math.abs(v - Math.round(v)) > 0.01).length;
    R.check("it glides: never more than a pixel a frame, mostly fractions of one (a screen pixel at a time)", steps.every((d) => d >= 0 && d <= 1.01) && frac >= 10 && frames[frames.length - 1] > frames[0], JSON.stringify(steps));
    R.check("the speed's title says the words a minute", /^About \d+ words a minute$/.test(await page.$eval("#autoSpeed", (e) => e.title)));
    /* small, and kept small */
    await page.tap("#autoMin"); await page.waitForTimeout(400);
    const s2 = await st(page);
    const lab = await page.$eval("#autoMin", (m) => [m.getAttribute("aria-label"), m.getAttribute("aria-expanded")].join("|"));
    R.check("Make it small: a pill of play / pause and the way back", s2.min && s2.w < 130 && lab === "Show the auto-scroll controls|false" && (await page.evaluate(() => localStorage.getItem("ll_auto_min"))) === "1", JSON.stringify(s2) + " " + lab);
    R.check("…which steps back a little while the text moves", (await page.$eval("#autoBar", (x) => getComputedStyle(x).opacity)) === "0.72");
    /* a finger that moves the text: paused while down, back a moment after it lifts */
    const cdp = await ctx.newCDPSession(page), pt = (x, y) => ({ x, y, radiusX: 4, radiusY: 4, force: 1, id: 1 });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(200, 500)] });
    for (let i = 1; i <= 6; i++){ await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(200, 500 + 15 * i)] }); await page.waitForTimeout(16); }
    const down = await st(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(400);
    const soon = await st(page);
    await page.waitForTimeout(1000);
    const later = await st(page);
    R.check("a finger that moves the text pauses it, with no shift left behind…", down.paused && down.why === "touch" && down.shift === 0 && down.transform === "", JSON.stringify(down));
    R.check("…and it carries on a moment after the finger lifts", soon.paused && !later.paused, JSON.stringify([soon.paused, later.paused]));
    /* a tap pauses for good; the pill's play button goes on */
    await page.touchscreen.tap(200, 420); await page.waitForTimeout(1600);
    const tap = await st(page);
    R.check("a tap pauses, and it stays paused", tap.paused && tap.why === "user", JSON.stringify(tap));
    await page.tap("#autoPlay"); await page.waitForTimeout(300);
    R.check("play goes on", !(await st(page)).paused);
    /* the controls back; slower and faster keep going while held */
    await page.tap("#autoMin"); await page.waitForTimeout(300);
    R.check("the way back: the whole bar again", !(await st(page)).min && (await page.evaluate(() => localStorage.getItem("ll_auto_min"))) === "0");
    const m0 = (await st(page)).mult;
    const fb = await page.$eval("#autoFaster", (x) => { const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(fb.x, fb.y)] });
    await page.waitForTimeout(1200);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
    const m1 = (await st(page)).mult;
    R.check("Faster held for a second keeps going (more than five steps), and stops when let go", m1 - m0 >= 0.5 && m1 <= 4, JSON.stringify({ m0, m1 }));
    await page.waitForTimeout(400);
    R.check("…and stays where it was let go", (await st(page)).mult === m1);
    await page.evaluate((m) => { localStorage.setItem("ll_autoscroll", "1"); }, m0);
    /* Stop: the strip back, nothing shifted */
    await page.tap("#autoStop"); await page.waitForTimeout(400);
    const s3 = await st(page);
    R.check("Stop: the pill goes, the strip comes back, nothing shifted", !s3.on && !s3.away && s3.transform === "", JSON.stringify(s3));
    /* small, next time too */
    await page.evaluate(() => window.__ll.Auto.setMin(true));
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const b0 = window.__ll.Library.books()[0]; if (window.__ll.state.mode !== "doc" && b0) window.__ll.Library.openId(b0.id); });
    await page.waitForFunction(() => document.getElementById("doc").textContent.length > 500, null, { timeout: 30000 });
    await page.evaluate(() => window.__ll.Auto.start()); await page.waitForTimeout(300);
    R.check("small stays small the next time", (await st(page)).min);
    await page.evaluate(() => window.__ll.Auto.stop());
    R.check("no page errors (phone)", !(page._errors || []).length, (page._errors || []).join(" | "));
    await ctx.close();
  });

  await guard("desktop", async () => {
    const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
    await ctx.addInitScript(QUIET);
    const page = await newPage(ctx, url);
    await openFixture(page, "sample.md");
    await page.keyboard.press("a"); await page.waitForTimeout(900);
    R.check("the a key starts it; no strip on a desktop", (await st(page)).on);
    await page.mouse.move(600, 400); await page.mouse.wheel(0, 120); await page.waitForTimeout(2000);
    const w = await st(page);
    R.check("the wheel pauses for good (the reader took over)", w.paused && w.why === "user", JSON.stringify(w));
    /* the end: it stops and says so */
    await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); window.__ll.Auto.resume(); });
    await page.waitForFunction(() => !window.__ll.Auto.isOn(), null, { timeout: 8000 }).catch(() => {});
    const e = await page.evaluate(() => ({ on: window.__ll.Auto.isOn(), toast: (document.getElementById("toast") || {}).textContent || "" }));
    R.check("at the end it stops, and says so", !e.on && /End of document/.test(e.toast), JSON.stringify(e));
    R.check("no page errors (desktop)", !(page._errors || []).length, (page._errors || []).join(" | "));
    await ctx.close();
  });

  await b.close(); server.close();
  process.exit(R.done());
})().catch((err) => { console.error(err); process.exit(1); });
