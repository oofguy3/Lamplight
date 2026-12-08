/* Pictures: a picture file opens as a page of its own (no stray text), stays in the library with a small
   picture on its card and out of the Continue card, adds no reading time, and a tap on any picture (a
   picture file, or a picture in a DOCX) opens the full-screen viewer, which zooms and closes.
     NODE_PATH=$(npm root -g) node tests/pictures.js        (LL_SHOTS=<dir> for screenshots) */
const path = require("path"), fs = require("fs"), os = require("os");
const { serve, browser, openFixture, makeReport } = require("./lib");

const SHOTS = process.env.LL_SHOTS || path.join(os.tmpdir(), "lamplight-pictures");
fs.mkdirSync(SHOTS, { recursive: true });
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "lamplight-pics-"));

/* a 600×400 PNG made here, without an image library: a blue field with a yellow block */
function png(w, h){
  const zlib = require("zlib");
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++){
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++){
      const o = y * (w * 3 + 1) + 1 + x * 3, inside = x > w * 0.3 && x < w * 0.7 && y > h * 0.25 && y < h * 0.75;
      raw[o] = inside ? 240 : 40; raw[o + 1] = inside ? 200 : 90; raw[o + 2] = inside ? 60 : 160;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const PNG = path.join(DIR, "Zizzy reference.png");
fs.writeFileSync(PNG, png(600, 400));

(async () => {
  const { server, url } = await serve(0, { overrides: { "/web-picture.png": () => fs.readFileSync(PNG), "/web-picture-2.png": () => fs.readFileSync(PNG) } });
  const b = await browser();
  const R = makeReport();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("ll_tips", "seen"); localStorage.setItem("ll_dictmode", "tap"); } catch(e){} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: "load" });

  const accept = await page.$eval("#fileInput", (i) => i.accept);
  R.check("the file picker offers pictures", /image\/\*/.test(accept) && /\.png/.test(accept), accept);

  /* a picture file */
  await page.setInputFiles("#fileInput", PNG);
  await page.waitForFunction(() => document.querySelector("#doc .ll-picture img") && document.querySelector("#doc .ll-picture img").naturalWidth > 0, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  let st = await page.evaluate(() => {
    const im = document.querySelector("#doc .ll-picture img"), r = im.getBoundingClientRect();
    return { mode: window.__ll.state.mode, picture: window.__ll.state.picture, text: document.getElementById("doc").textContent.trim().length,
             w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), alt: im.alt, fname: document.getElementById("fname").textContent };
  });
  R.check("a picture opens as a page of its own, no stray text", st.mode === "doc" && st.picture && st.text === 0 && st.w > 300 && st.alt === "Zizzy reference", JSON.stringify(st));
  R.check("…the whole of it on screen", st.bottom <= 844, JSON.stringify(st));
  await page.screenshot({ path: path.join(SHOTS, "picture-page.png") });

  /* the viewer: a tap opens it, a double tap zooms in, another out, Escape closes */
  await page.tap("#doc .ll-picture img");
  await page.waitForTimeout(300);
  st = await page.evaluate(() => ({ on: document.getElementById("picView").classList.contains("on"), focus: document.activeElement && document.activeElement.className, src: !!document.querySelector("#picView img").getAttribute("src") }));
  R.check("a tap on the picture opens the viewer, focus on its close button", st.on && st.src && /pv-x/.test(st.focus), JSON.stringify(st));
  const zoom = () => page.evaluate(() => { const t = document.querySelector("#picView img").style.transform; const m = /scale\(([\d.]+)\)/.exec(t); return m ? +m[1] : 1; });
  await page.tap("#picView img"); await page.waitForTimeout(80); await page.tap("#picView img");
  await page.waitForTimeout(300);
  const z1 = await zoom();
  R.check("a double tap zooms in", z1 > 2, String(z1));
  await page.screenshot({ path: path.join(SHOTS, "picture-viewer-zoomed.png") });
  await page.tap("#picView img"); await page.waitForTimeout(80); await page.tap("#picView img");
  await page.waitForTimeout(300);
  R.check("…and another back out", (await zoom()) === 1, String(await zoom()));
  await page.click('#picView [data-pv="in"]'); await page.waitForTimeout(100);
  R.check("the + button zooms in", (await zoom()) > 1.5, String(await zoom()));
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  st = await page.evaluate(() => ({ on: document.getElementById("picView").classList.contains("on"), lock: document.documentElement.classList.contains("lock-pic") }));
  R.check("Escape closes it and lets go of the page", !st.on && !st.lock, JSON.stringify(st));
  /* a tap beside the picture closes it */
  await page.tap("#doc .ll-picture img"); await page.waitForTimeout(300);
  await page.touchscreen.tap(195, 815); await page.waitForTimeout(600);
  R.check("a tap beside the picture closes the viewer", !(await page.evaluate(() => document.getElementById("picView").classList.contains("on"))));

  /* no reading time, no Finished card for a picture */
  const t0 = await page.evaluate(() => { const s = window.llStats.snapshot(); return (s.days[s.today] || { ms: 0 }).ms; });
  for (let i = 0; i < 3; i++){ await page.evaluate(() => { window.dispatchEvent(new Event("pointerdown")); window.llStats.tick(); }); }
  const t1 = await page.evaluate(() => { const s = window.llStats.snapshot(); return (s.days[s.today] || { ms: 0 }).ms; });
  R.check("looking at a picture adds no reading time", t1 === t0, t0 + " → " + t1);

  /* a book after the picture: the picture is in the library with a small picture on its card, not on the Continue card */
  await openFixture(page, "sample.docx");
  await page.waitForTimeout(500);
  st = await page.evaluate(() => ({ picture: window.__ll.state.picture, text: document.getElementById("doc").textContent.length }));
  R.check("the next file is a book again", !st.picture && st.text > 100, JSON.stringify(st));
  await page.keyboard.press("h"); await page.waitForTimeout(600);
  st = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("#libList .lib-item")).map((c) => ({ name: c.querySelector(".lib-name").textContent, thumb: !!c.querySelector(".lib-thumb img"), meta: c.querySelector(".lib-meta").textContent }));
    const cc = document.getElementById("continueCard");
    return { cards, cont: cc ? cc.querySelector(".cc-title").textContent : null };
  });
  const picCard = st.cards.find((c) => /Zizzy/.test(c.name));
  R.check("the picture stays in the library, its card showing it", !!picCard && picCard.thumb && /^Picture · PNG/.test(picCard.meta), JSON.stringify(st.cards));
  R.check("…and the Continue card is the book", st.cont && !/Zizzy/.test(st.cont), String(st.cont));
  await page.screenshot({ path: path.join(SHOTS, "picture-library.png") });
  /* opened again from the library, it is still the picture */
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll("#libList .lib-open")).find((x) => /Zizzy/.test(x.textContent)); b.click(); });
  await page.waitForFunction(() => document.querySelector("#doc .ll-picture img") && document.querySelector("#doc .ll-picture img").naturalWidth > 0, null, { timeout: 15000 }).catch(() => null);
  R.check("opened again from the library it is the picture", await page.evaluate(() => window.__ll.state.picture && !!document.querySelector("#doc .ll-picture img")));

  /* a picture inside a book: a tap shows it full size */
  const DOCX = path.join(DIR, "bible.docx");
  const made = (() => { try { require("child_process").execFileSync("python3", ["-c", [
    "import docx,sys", "d=docx.Document()", "d.add_heading('Character Bible',1)", "d.add_paragraph('Zizzy, as she looks in winter.')",
    "d.add_picture(sys.argv[1], width=docx.shared.Inches(4))", "d.add_paragraph('After the picture.')", "d.save(sys.argv[2])"].join("\n"), PNG, DOCX]); return true; } catch(e){ return false; } })();
  if (made){
    await page.setInputFiles("#fileInput", DOCX);
    await page.waitForFunction(() => document.querySelector("#doc img") && document.querySelector("#doc img").naturalWidth > 0 && !window.__ll.state.picture, null, { timeout: 15000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector("#doc img").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await page.tap("#doc img"); await page.waitForTimeout(300);
    st = await page.evaluate(() => ({ on: document.getElementById("picView").classList.contains("on"), card: document.getElementById("dictCard").classList.contains("open") }));
    R.check("a tap on a picture in a DOCX opens the viewer (and no dictionary card)", st.on && !st.card, JSON.stringify(st));
    await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  } else console.log("  (python-docx missing: the DOCX check is skipped)");

  /* ---------- pictures inside other files: shown, or a note in their place that leaves the text as it was ---------- */
  const pngB64 = fs.readFileSync(PNG).toString("base64");
  const notes = () => page.evaluate(() => Array.from(document.querySelectorAll("#doc .ll-nopic")).map((x) => x.getAttribute("data-label")));
  const shownImgs = () => page.evaluate(() => Array.from(document.querySelectorAll("#doc img")).filter((i) => i.complete && i.naturalWidth > 0).length);
  const waitDoc = (re) => page.waitForFunction((src) => new RegExp(src).test(document.getElementById("doc").textContent), re.source, { timeout: 20000 });

  /* Markdown: a picture in a folder beside the file can't come: a note, no broken picture, no text added */
  const MD = path.join(DIR, "notes.md");
  fs.writeFileSync(MD, "# Markdown pictures\n\nFrom a folder:\n\n![the map](images/map.png)\n\nEmbedded:\n\n![inline](data:image/png;base64," + pngB64 + ")\n\nThe end.\n");
  await page.setInputFiles("#fileInput", MD);
  await waitDoc(/Markdown pictures/); await page.waitForTimeout(800);
  let n = await notes(), text = await page.evaluate(() => document.getElementById("doc").textContent.replace(/\s+/g, " ").trim());
  R.check("Markdown: a picture from a folder beside the file becomes a note, the embedded one shows", n.length === 1 && /isn’t inside this file — the map/.test(n[0]) && (await shownImgs()) === 1, JSON.stringify(n));
  R.check("…and the note adds no words to the text", text === "Markdown pictures From a folder: Embedded: The end.", text);

  /* a web page: its web pictures stay (they used to be dropped for their alt text); offline they wait with a note
     and come back with the connection */
  const WEB = url + "web-picture.png";
  const HTML = path.join(DIR, "page.html");
  fs.writeFileSync(HTML, '<html><head><title>Web pictures</title></head><body><h1>Web pictures</h1><p>From the web:</p><p><img src="' + WEB + '" alt="the coast"></p><p>The end.</p></body></html>');
  await page.setInputFiles("#fileInput", HTML);
  await waitDoc(/Web pictures/); await page.waitForTimeout(1200);
  st = await page.evaluate(() => { const i = document.querySelector("#doc img"); return { img: !!i, ref: i && i.getAttribute("referrerpolicy"), shown: !!(i && i.complete && i.naturalWidth > 0), text: document.getElementById("doc").textContent.replace(/\s+/g, " ").trim() }; });
  R.check("a web page keeps its web pictures, asked for without a referrer, and shows them", st.img && st.ref === "no-referrer" && st.shown && !/\[the coast\]/.test(st.text), JSON.stringify(st));
  /* a picture the browser has not fetched before (the first is in its cache now, and would show offline too) */
  const HTML2 = path.join(DIR, "page2.html");
  fs.writeFileSync(HTML2, fs.readFileSync(HTML, "utf8").replace("web-picture.png", "web-picture-2.png"));
  await ctx.setOffline(true);
  await page.setInputFiles("#fileInput", HTML2);
  await waitDoc(/Web pictures/); await page.waitForTimeout(1200);
  n = await notes();
  R.check("offline, a web picture waits with a note", n.length === 1 && /shows when you’re online — the coast/.test(n[0]), JSON.stringify(n));
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForTimeout(1200);
  R.check("…and shows once the connection is back", (await notes()).length === 0 && (await shownImgs()) === 1, JSON.stringify(await notes()));

  /* an EPUB picture with a srcset of the book's own paths: shown from its src (the srcset used to break it) */
  const JSZip = require("../vendor/jszip.min.js");
  const ep = new JSZip();
  ep.file("mimetype", "application/epub+zip", { compression: "STORE" });
  ep.file("META-INF/container.xml", '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  ep.file("OEBPS/content.opf", '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Picture Book</dc:title><dc:identifier id="id">pb</dc:identifier><dc:language>en</dc:language></metadata><manifest><item id="c1" href="Text/c1.xhtml" media-type="application/xhtml+xml"/><item id="i1" href="Images/map.png" media-type="image/png"/></manifest><spine><itemref idref="c1"/></spine></package>');
  ep.file("OEBPS/Text/c1.xhtml", '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Picture Book</h1><p><img src="../Images/map.png" srcset="../Images/map.png 1x, ../Images/map.png 2x" alt="map"/></p><p>The end.</p></body></html>');
  ep.file("OEBPS/Images/map.png", fs.readFileSync(PNG));
  const EPUB = path.join(DIR, "picture-book.epub");
  fs.writeFileSync(EPUB, await ep.generateAsync({ type: "nodebuffer" }));
  await page.setInputFiles("#fileInput", EPUB);
  await waitDoc(/Picture Book/); await page.waitForTimeout(1200);
  st = await page.evaluate(() => { const i = document.querySelector("#doc img"); return { shown: !!(i && i.complete && i.naturalWidth > 0), srcset: i && i.getAttribute("srcset") }; });
  R.check("an EPUB picture with a srcset of the book's own paths shows", st.shown && !st.srcset, JSON.stringify(st));

  /* a DOCX picture in a format no browser draws (EMF here, TIFF alike): a note naming the format */
  if (made){
    const ODD = path.join(DIR, "odd.docx");
    const doc = await JSZip.loadAsync(fs.readFileSync(DOCX));
    const media = Object.keys(doc.files).filter((k) => /^word\/media\//.test(k))[0];
    const rels = await doc.file("word/_rels/document.xml.rels").async("string");
    doc.file("word/media/odd.emf", Buffer.from([1, 0, 0, 0].concat(new Array(80).fill(0))));
    doc.file("word/_rels/document.xml.rels", rels.replace(media.replace(/^word\//, ""), "media/odd.emf"));
    const types = await doc.file("[Content_Types].xml").async("string");
    doc.file("[Content_Types].xml", types.indexOf('Extension="emf"') < 0 ? types.replace("</Types>", '<Default Extension="emf" ContentType="image/x-emf"/></Types>') : types);
    fs.writeFileSync(ODD, await doc.generateAsync({ type: "nodebuffer" }));
    await page.setInputFiles("#fileInput", ODD);
    await waitDoc(/Character Bible/); await page.waitForTimeout(1200);
    n = await notes();
    R.check("a DOCX picture in EMF format gets a note naming the format, not a broken picture", n.length === 1 && /in EMF format/.test(n[0]) && (await page.$$("#doc img")).length === 0, JSON.stringify(n));
  }

  R.check("no page errors", !errors.length, errors.join(" | "));
  await ctx.close(); await b.close(); server.close();
  fs.rmSync(DIR, { recursive: true, force: true });
  R.done();
})();
