"use strict";
// Synchronizácia osobných údajov a úpravy receptov cez GitHub.
// Bez prístupového kľúča sa nič neposiela a všetko ostáva iba v prehliadači.

const GH = { majitel: "PitoRito", web: "kucharka", udaje: "kucharka-data", subor: "udaje.json" };
const prihlasena = () => !!nacitaj("kluc", "");
let stavSync = "";
let casovacSync = null;
let radSync = Promise.resolve();

/* ---------- GitHub API ---------- */

async function github(repo, cesta, volby = {}) {
  const odpoved = await fetch(`https://api.github.com/repos/${GH.majitel}/${repo}${cesta}`, {
    ...volby,
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + nacitaj("kluc", "") }
  });
  if (!odpoved.ok) throw Object.assign(new Error(`GitHub ${odpoved.status}`), { status: odpoved.status });
  return odpoved.json();
}

const naBase64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(""));
const zBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

async function citajSubor(repo, cesta) {
  try {
    const odpoved = await github(repo, "/contents/" + cesta);
    return { data: JSON.parse(zBase64(odpoved.content)), sha: odpoved.sha };
  } catch (chyba) {
    if (chyba.status === 404) return { data: null };
    throw chyba;
  }
}

function zapisSubor(repo, cesta, data, sha, sprava) {
  return github(repo, "/contents/" + cesta, {
    method: "PUT",
    body: JSON.stringify({ message: sprava, content: naBase64(JSON.stringify(data, null, 2) + "\n"), sha })
  });
}

/* ---------- zlúčenie údajov z dvoch zariadení ---------- */

// Pri každom údaji vyhráva novšia zmena.
function zlucUdaje(tu, tam) {
  const moje = {};
  for (const id of new Set([...Object.keys(tu.moje ?? {}), ...Object.keys(tam.moje ?? {})])) {
    const a = tu.moje?.[id] ?? {};
    const b = tam.moje?.[id] ?? {};
    const spolu = {};
    const casy = {};
    for (const pole of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (pole === "_t") continue;
      const ta = a._t?.[pole] ?? 0;
      const tb = b._t?.[pole] ?? 0;
      const zTam = !(pole in a) || (pole in b && tb > ta);
      spolu[pole] = zTam ? b[pole] : a[pole];
      casy[pole] = zTam ? tb : ta;
    }
    moje[id] = { ...spolu, _t: casy };
  }
  const vysledok = { moje, casy: {} };
  for (const kluc of ["nakup", "kupene"]) {
    const ta = tu.casy?.[kluc] ?? 0;
    const tb = tam.casy?.[kluc] ?? 0;
    const zTam = tam[kluc] !== undefined && (tu[kluc] === undefined || tb > ta);
    vysledok[kluc] = zTam ? tam[kluc] : tu[kluc];
    vysledok.casy[kluc] = zTam ? tb : ta;
  }
  return vysledok;
}

const lokalneUdaje = () => ({
  moje: nacitaj("moje", {}),
  nakup: nacitaj("nakup", undefined),
  kupene: nacitaj("kupene", undefined),
  casy: nacitaj("casy", {})
});

// Porovnanie bez ohľadu na poradie kľúčov.
const odtlacok = (x) => JSON.stringify(x, (_, v) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);

function nastavStav(text) {
  stavSync = text;
  document.querySelectorAll(".stav-sync").forEach((p) => { p.textContent = text; });
}

async function jednaSynchronizacia() {
  for (let pokus = 0; pokus < 3; pokus++) {
    const tam = await citajSubor(GH.udaje, GH.subor);
    // Od prečítania po uloženie sa nečaká, aby sa nestratila práve písaná poznámka.
    const predtym = lokalneUdaje();
    const spolu = zlucUdaje(predtym, tam.data ?? {});
    for (const [kluc, hodnota] of Object.entries(spolu)) {
      if (hodnota !== undefined) localStorage.setItem("kucharka." + kluc, JSON.stringify(hodnota));
    }
    const zmeneneTu = odtlacok(zlucUdaje(predtym, {})) !== odtlacok(spolu);
    if (!tam.data || odtlacok(zlucUdaje(tam.data, {})) !== odtlacok(spolu)) {
      try {
        await zapisSubor(GH.udaje, GH.subor, spolu, tam.sha, "Zmena údajov");
      } catch (chyba) {
        if (chyba.status === 409 || chyba.status === 422) continue; // medzitým zapísalo iné zariadenie
        throw chyba;
      }
    }
    return zmeneneTu;
  }
  throw new Error("údaje sa stále menia");
}

// Zverejní Petrine vyskúšané, hodnotenia a poznámky do assets/petra.json (obľúbené a komentáre pre Claude nie).
async function publikuj() {
  const cielova = {};
  const moje = nacitaj("moje", {});
  for (const id of Object.keys(moje).sort()) {
    const cast = verejnaCast(moje[id]);
    if (Object.keys(cast).length) cielova[id] = cast;
  }
  for (let pokus = 0; pokus < 3; pokus++) {
    const tam = await citajSubor(GH.web, "assets/petra.json");
    if (odtlacok(tam.data ?? {}) === odtlacok(cielova)) return;
    try {
      await zapisSubor(GH.web, "assets/petra.json", cielova, tam.sha, "Petrine označenia");
      return;
    } catch (chyba) {
      if (chyba.status !== 409 && chyba.status !== 422) throw chyba;
    }
  }
  throw new Error("verejné označenia sa stále menia");
}

function synchronizuj() {
  clearTimeout(casovacSync);
  casovacSync = null;
  if (!prihlasena()) return Promise.resolve();
  radSync = radSync.then(async () => {
    nastavStav("Synchronizujem…");
    try {
      const zmeneneTu = await jednaSynchronizacia();
      await publikuj();
      nastavStav("Synchronizované ✓");
      pocitadlo();
      // Prekresliť, len keď používateľka práve nepíše.
      if (zmeneneTu && !document.activeElement?.matches("textarea, input")) smeruj(true);
    } catch (chyba) {
      nastavStav(chyba.status === 401 || chyba.status === 403
        ? "Kľúč neplatí alebo vypršal – zadajte nový v Nastaveniach."
        : "Neuložené na GitHub (" + chyba.message + "). V tomto prehliadači údaje ostávajú.");
    }
  });
  return radSync;
}

function naplanujSync() {
  if (!prihlasena()) return;
  clearTimeout(casovacSync);
  casovacSync = setTimeout(synchronizuj, 2500);
  nastavStav("Čaká na uloženie…");
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" || casovacSync) synchronizuj();
});

/* ---------- nastavenia ---------- */

function blokSynchronizacie() {
  const blok = el("section");
  const hlaska = el("p", { "aria-live": "polite" });

  if (prihlasena()) {
    const komentare = recepty.filter((r) => mojeUdaje(r.id).komentar?.trim());
    blok.append(
      el("h2", {}, "Synchronizácia"),
      el("p", {}, "Toto zariadenie je prihlásené."),
      el("p", { className: "tlmeny stav-sync" }, stavSync),
      el("div", { className: "akcie" },
        el("button", { className: "hlavne", onclick: () => synchronizuj() }, "Synchronizovať teraz"),
        el("button", {
          onclick: () => { localStorage.removeItem("kucharka.kluc"); smeruj(); }
        }, "Odhlásiť toto zariadenie")
      ),
      el("h2", {}, `Komentáre pre Claude (${komentare.length})`),
      komentare.length
        ? el("ul", {}, komentare.map((r) => el("li", {},
            el("a", { href: "#/recept/" + r.id }, r.nazov), ": " + mojeUdaje(r.id).komentar)))
        : el("p", { className: "tlmeny" }, "Žiadne nevybavené komentáre.")
    );
    return blok;
  }

  const vstup = el("input", { type: "password", autocomplete: "off", placeholder: "github_pat_…", "aria-label": "Prístupový kľúč" });
  blok.append(
    el("h2", {}, "Synchronizácia"),
    el("p", {}, "Po vložení prístupového kľúča sa obľúbené, vyskúšané, poznámky, vlastné štítky a nákupný zoznam " +
      "ukladajú do súkromného úložiska a uvidíte ich na každom prihlásenom zariadení. " +
      "Pribudne aj pole pre komentáre, úprava a pridávanie receptov."),
    el("div", { className: "akcie" }, vstup,
      el("button", {
        className: "hlavne",
        onclick: async () => {
          uloz("kluc", vstup.value.trim());
          hlaska.textContent = "Overujem…";
          try {
            await github(GH.udaje, "");
            await synchronizuj();
            smeruj();
          } catch {
            localStorage.removeItem("kucharka.kluc");
            hlaska.textContent = "Kľúč nefunguje. Skontrolujte, či má prístup k obom úložiskám.";
          }
        }
      }, "Prihlásiť")
    ),
    hlaska,
    el("p", { className: "tlmeny" }, "Kľúč ostáva uložený v tomto prehliadači. Nevkladajte ho na cudzom alebo spoločnom počítači.")
  );
  return blok;
}

/* ---------- úprava a pridanie receptu ---------- */

const cisloDoTextu = (n) => String(n).replace(".", ",");

function ingrediencieNaText(skupiny) {
  return skupiny.flatMap((s) => [
    ...(s.skupina ? ["## " + s.skupina] : []),
    ...s.polozky.map((p) => {
      if (p.mnozstvo === undefined && !p.jednotka) return [p.nazov, p.poznamka].filter(Boolean).join(" | ");
      let mn = p.mnozstvo === undefined ? "" : cisloDoTextu(p.mnozstvo);
      if (p.mnozstvoDo !== undefined) mn += "-" + cisloDoTextu(p.mnozstvoDo);
      return [mn, p.jednotka ?? "", p.nazov, ...(p.poznamka ? [p.poznamka] : [])].join(" | ");
    })
  ]).join("\n");
}

function textNaIngrediencie(text) {
  const skupiny = [];
  for (const riadok of text.split("\n").map((r) => r.trim()).filter(Boolean)) {
    if (riadok.startsWith("##")) {
      skupiny.push({ skupina: riadok.replace(/^#+\s*/, ""), polozky: [] });
      continue;
    }
    if (!skupiny.length) skupiny.push({ polozky: [] });
    const casti = riadok.split("|").map((c) => c.trim());
    const polozka = {};
    if (casti.length >= 3) {
      const [mn, jednotka, nazov, ...poznamka] = casti;
      if (mn) {
        const cisla = mn.split(/\s*[-–]\s*/).map((c) => Number(c.replace(",", ".")));
        if (cisla.length > 2 || cisla.some((c) => !(c > 0))) throw new Error(`Množstvo „${mn}“ nie je číslo.`);
        [polozka.mnozstvo] = cisla;
        if (cisla.length === 2) polozka.mnozstvoDo = cisla[1];
      }
      if (jednotka) polozka.jednotka = jednotka;
      polozka.nazov = nazov;
      if (poznamka.join(" ")) polozka.poznamka = poznamka.join(" | ");
    } else {
      polozka.nazov = casti[0];
      if (casti[1]) polozka.poznamka = casti[1];
    }
    if (!polozka.nazov) throw new Error(`V riadku „${riadok}“ chýba názov.`);
    skupiny.at(-1).polozky.push(polozka);
  }
  return skupiny;
}

const riadky = (text) => text.split("\n").map((r) => r.trim()).filter(Boolean);

const idZNazvu = (nazov) => bezDiakritiky(nazov).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// Zapíše nový recept do zoznamu. Pri súbežnej zmene to skúsi znova.
async function pridajDoZoznamu(id) {
  for (let pokus = 0; ; pokus++) {
    const zoznam = await citajSubor(GH.web, "recipes/index.json");
    if (!zoznam.data) throw new Error("zoznam receptov sa nenašiel");
    if (zoznam.data.includes(id)) return;
    try {
      await zapisSubor(GH.web, "recipes/index.json", [...zoznam.data, id], zoznam.sha, "Nový recept v zozname: " + id);
      return;
    } catch (chyba) {
      if (chyba.status !== 409 || pokus === 2) throw chyba;
    }
  }
}

// Vytvorí súbor nového receptu a vráti jeho id; obsadené meno dostane číslo.
async function vytvorRecept(recept) {
  const zaklad = idZNazvu(recept.nazov);
  for (let n = 1; n <= 20; n++) {
    const id = n === 1 ? zaklad : `${zaklad}-${n}`;
    if (id === "index" || (await citajSubor(GH.web, `recipes/${id}.json`)).data) continue;
    await zapisSubor(GH.web, `recipes/${id}.json`, { id, ...recept }, undefined, "Nový recept: " + recept.nazov);
    return id;
  }
  throw new Error("receptov s týmto názvom je priveľa, zmeňte názov");
}

// Bez id sa otvorí prázdny formulár na nový recept.
async function zobrazUpravu(id) {
  const adresa = id ? "#/upravit/" + id : "#/novy";
  const spat = id
    ? el("a", { href: "#/recept/" + id }, "Späť na recept")
    : el("a", { href: "#/" }, "Späť na recepty");
  if (!prihlasena()) {
    obsah.replaceChildren(el("p", {}, "Pridávať a upravovať sa dá po prihlásení v Nastaveniach. ", spat));
    return;
  }
  const cesta = `recipes/${id}.json`;
  let subor = { data: { porcie: 1, stitky: [], zalozky: [], ingrediencie: [], postup: [] } };
  if (id) {
    obsah.replaceChildren(el("p", {}, "Načítavam…"));
    try {
      subor = await citajSubor(GH.web, cesta);
      if (!subor.data) throw new Error("recept sa nenašiel");
    } catch (chyba) {
      obsah.replaceChildren(el("p", {}, "Recept sa nepodarilo načítať: " + chyba.message + " ", spat));
      return;
    }
  }
  if (location.hash !== adresa) return; // medzitým sa otvorila iná stránka
  const r = subor.data;
  let vytvorene = null; // id už zapísaného nového receptu, ak zlyhal zápis do zoznamu

  const text = (value) => el("input", { type: "text", value: value ?? "" });
  const velky = (value, rows) => el("textarea", { rows, value });
  const cele = (value) => el("input", { type: "number", min: 0, step: 1, value: value ?? "" });
  const vstupy = {
    nazov: text(r.nazov), popis: text(r.popis),
    kategoria: el("select", {},
      el("option", { value: "" }, "– vyberte –"),
      [...new Set([...recepty.map((x) => x.kategoria), r.kategoria].filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "sk"))
        .map((k) => el("option", { value: k, selected: k === r.kategoria }, k))),
    zdrojNazov: text(r.zdroj?.nazov), zdrojUrl: text(r.zdroj?.url), porcie: cele(r.porcie), jednotkaPorcii: text(r.jednotkaPorcii),
    casPripravy: cele(r.casPripravy), casVarenia: cele(r.casVarenia), stitky: text(r.stitky.join(", ")),
    ingrediencie: velky(ingrediencieNaText(r.ingrediencie), 14), postup: velky(r.postup.join("\n"), 12),
    tipy: velky((r.tipy ?? []).join("\n"), 4)
  };
  const zalozkyVstup = zalozky.map((z) => el("label", {},
    el("input", { type: "checkbox", value: z, checked: r.zalozky.includes(z) }), " " + z));
  const hlaska = el("p", { "aria-live": "polite" });
  const ulozit = el("button", { className: "hlavne" }, "Uložiť");

  ulozit.addEventListener("click", async () => {
    const novy = { ...r };
    try {
      novy.nazov = vstupy.nazov.value.trim();
      novy.porcie = Number(vstupy.porcie.value);
      novy.kategoria = vstupy.kategoria.value;
      const url = vstupy.zdrojUrl.value.trim();
      if (url && !/^https?:\/\/\S+$/.test(url)) throw new Error("Odkaz na zdroj musí začínať http:// alebo https://.");
      const zdroj = vstupy.zdrojNazov.value.trim() || (url ? new URL(url).hostname.replace(/^www\./, "") : "");
      if (zdroj) novy.zdroj = url ? { nazov: zdroj, url } : { nazov: zdroj };
      else delete novy.zdroj;
      novy.stitky = vstupy.stitky.value.split(",").map((s) => s.trim()).filter(Boolean);
      novy.zalozky = zalozkyVstup.map((l) => l.firstChild).filter((i) => i.checked).map((i) => i.value);
      novy.ingrediencie = textNaIngrediencie(vstupy.ingrediencie.value);
      novy.postup = riadky(vstupy.postup.value);
      novy.tipy = riadky(vstupy.tipy.value);
      for (const k of ["popis", "jednotkaPorcii"]) novy[k] = vstupy[k].value.trim();
      for (const k of ["casPripravy", "casVarenia"]) novy[k] = Number(vstupy[k].value);
      for (const k of ["popis", "jednotkaPorcii", "casPripravy", "casVarenia"]) if (!novy[k]) delete novy[k];
      if (!novy.tipy.length) delete novy.tipy;
      const chyba = !idZNazvu(novy.nazov) ? "Chýba názov." : !novy.kategoria ? "Vyberte kategóriu." : !(novy.porcie > 0) ? "Počet porcií musí byť aspoň 1."
        : !novy.stitky.length ? "Zadajte aspoň jeden štítok."
        : !novy.ingrediencie.length ? "Chýbajú ingrediencie." : !novy.postup.length ? "Chýba postup." : "";
      if (chyba) throw new Error(chyba);
    } catch (chyba) {
      hlaska.textContent = chyba.message;
      return;
    }
    ulozit.disabled = true;
    hlaska.textContent = "Ukladám…";
    let ulozene = novy;
    try {
      if (id) {
        await zapisSubor(GH.web, cesta, novy, subor.sha, "Úprava receptu: " + novy.nazov);
      } else {
        novy.pridane = new Date().toISOString().slice(0, 10);
        if (!vytvorene) vytvorene = await vytvorRecept(novy);
        await pridajDoZoznamu(vytvorene);
        ulozene = { id: vytvorene, ...novy };
      }
    } catch (chyba) {
      ulozit.disabled = false;
      hlaska.textContent = chyba.status === 409
        ? "Recept sa medzitým zmenil. Obnovte stránku a upravte ho znova."
        : "Uloženie zlyhalo: " + chyba.message;
      return;
    }
    // Zverejnená stránka sa obnoví až o chvíľu, dovtedy sa ukazuje uložená verzia.
    const upravy = nacitaj("upravy", {});
    upravy[ulozene.id] = { recept: ulozene, cas: Date.now(), novy: !id || upravy[ulozene.id]?.novy };
    uloz("upravy", upravy);
    pouziUpravy();
    location.hash = "#/recept/" + ulozene.id;
  });

  obsah.replaceChildren(
    el("h1", {}, id ? "Upraviť recept" : "Nový recept"),
    el("p", { className: "tlmeny" }, "Pozor: recepty sú verejné, nepíšte do nich osobné údaje."),
    el("div", { className: "uprava" },
      pole("Názov", vstupy.nazov), pole("Krátky popis", vstupy.popis), pole("Kategória", vstupy.kategoria),
      pole("Porcie (počet)", vstupy.porcie), pole("Označenie porcií, napr. „Počet kusov:“", vstupy.jednotkaPorcii),
      pole("Príprava (min)", vstupy.casPripravy), pole("Varenie/pečenie (min)", vstupy.casVarenia),
      pole("Štítky (oddelené čiarkou)", vstupy.stitky),
      el("fieldset", {}, el("legend", {}, "Záložky (označte Sladké alebo Slané)"), zalozkyVstup),
      pole("Ingrediencie – riadok: množstvo | jednotka | názov | poznámka; skupina: ## Názov", vstupy.ingrediencie),
      pole("Postup – jeden krok na riadok", vstupy.postup),
      pole("Tipy – jeden na riadok", vstupy.tipy),
      pole("Zdroj (stránka, kniha, od koho)", vstupy.zdrojNazov), pole("Odkaz na zdroj", vstupy.zdrojUrl)
    ),
    el("div", { className: "akcie" }, ulozit, spat),
    hlaska
  );
}

// Nedávno upravené recepty, kým sa neobnoví zverejnená stránka.
function pouziUpravy() {
  const upravy = nacitaj("upravy", {});
  for (const [id, uprava] of Object.entries(upravy)) {
    const i = recepty.findIndex((r) => r.id === id);
    if (Date.now() - uprava.cas > 15 * 60 * 1000 || (i < 0 && !uprava.novy)) delete upravy[id];
    else if (i < 0) recepty.push(uprava.recept);
    else recepty[i] = uprava.recept;
  }
  recepty.sort((a, b) => a.nazov.localeCompare(b.nazov, "sk"));
  uloz("upravy", upravy);
}


/* ---------- recepty z odkazu alebo fotky (fronta pre Claude) ---------- */

const FRONTA = "fronta.json";

// Fotka sa zmenší a znova uloží ako JPEG, čím zmizne aj poloha a ďalšie metadáta.
async function zmensiFotku(subor) {
  const obrazok = await createImageBitmap(subor);
  const mierka = Math.min(1, 1800 / Math.max(obrazok.width, obrazok.height));
  const platno = document.createElement("canvas");
  platno.width = Math.round(obrazok.width * mierka);
  platno.height = Math.round(obrazok.height * mierka);
  platno.getContext("2d").drawImage(obrazok, 0, 0, platno.width, platno.height);
  for (const kvalita of [0.85, 0.7, 0.55]) {
    const blob = await new Promise((hotovo) => platno.toBlob(hotovo, "image/jpeg", kvalita));
    if (blob.size < 700000 || kvalita === 0.55) {
      const bajty = new Uint8Array(await blob.arrayBuffer());
      let text = "";
      for (let i = 0; i < bajty.length; i += 0x8000) text += String.fromCharCode(...bajty.subarray(i, i + 0x8000));
      return btoa(text);
    }
  }
}

// Upraví zoznam žiadostí v súkromnom úložisku, pri súbehu to skúsi znova.
async function upravFrontu(zmena) {
  for (let pokus = 0; pokus < 3; pokus++) {
    const tam = await citajSubor(GH.udaje, FRONTA);
    const novy = zmena(tam.data ?? []);
    try {
      await zapisSubor(GH.udaje, FRONTA, novy, tam.sha, "Zmena fronty receptov");
      return novy;
    } catch (chyba) {
      if (chyba.status !== 409 && chyba.status !== 422) throw chyba;
    }
  }
  throw new Error("zoznam sa stále mení");
}

async function zmazSuborZFronty(cesta) {
  try {
    const subor = await github(GH.udaje, "/contents/" + cesta);
    await github(GH.udaje, "/contents/" + cesta, { method: "DELETE", body: JSON.stringify({ message: "Fotka zrušená", sha: subor.sha }) });
  } catch (chyba) {
    if (chyba.status !== 404) throw chyba;
  }
}

async function zobrazFrontu() {
  if (!prihlasena()) {
    obsah.replaceChildren(el("p", {}, "Pridávať recepty sa dá po prihlásení v Nastaveniach. ", el("a", { href: "#/" }, "Späť na recepty")));
    return;
  }
  const hlaska = el("p", { "aria-live": "polite" });
  const zoznam = el("div");
  const url = el("input", { type: "url", placeholder: "https://…", "aria-label": "Odkaz na recept" });
  const fotky = el("input", { type: "file", accept: "image/*", multiple: true, "aria-label": "Fotky receptu" });
  const poznamka = el("input", { type: "text", placeholder: "Poznámka (nepovinné), napr. „len krém“", "aria-label": "Poznámka" });
  let polozky = [];

  function vykresli() {
    zoznam.replaceChildren(
      el("h2", {}, `Čaká na spracovanie (${polozky.length})`),
      polozky.length ? el("ul", {}, polozky.map((p) => el("li", {},
        p.url ? el("span", {}, "Odkaz: " + p.url) : el("span", {}, `Fotky: ${p.fotky.length}`),
        p.poznamka ? el("span", { className: "tlmeny" }, " – " + p.poznamka) : null, " ",
        el("button", { onclick: async () => {
          hlaska.textContent = "Ruším…";
          try {
            polozky = await upravFrontu((v) => v.filter((x) => x.id !== p.id));
            for (const f of p.fotky ?? []) await zmazSuborZFronty(f);
            hlaska.textContent = "";
            vykresli();
          } catch (chyba) { hlaska.textContent = "Nepodarilo sa zrušiť: " + chyba.message; }
        } }, "Zrušiť"))))
        : el("p", { className: "tlmeny" }, "Nič nečaká.")
    );
  }

  async function pridaj(polozka, nahraj) {
    hlaska.textContent = "Ukladám…";
    try {
      await nahraj?.();
      polozky = await upravFrontu((v) => [...v, polozka]);
      hlaska.textContent = "Uložené. Napíšte Claude „spracuj recepty“.";
      url.value = ""; fotky.value = ""; poznamka.value = "";
      vykresli();
    } catch (chyba) {
      hlaska.textContent = "Nepodarilo sa uložiť: " + chyba.message;
    }
  }

  obsah.replaceChildren(
    el("h1", {}, "Pridať recept z odkazu alebo fotky"),
    el("p", { className: "tlmeny" }, "Odkaz a fotky sa uložia súkromne. Keď Claude napíšete „spracuj recepty“, prepíše ich do receptu v rovnakom štýle ako ostatné a zverejní."),
    el("div", { className: "uprava" },
      pole("Odkaz na recept", url),
      pole("Fotky receptu (jeden recept, viac fotiek naraz)", fotky),
      pole("Poznámka", poznamka),
      el("div", { className: "akcie" },
        el("button", { className: "hlavne", onclick: () => {
          const adresa = url.value.trim();
          if (!/^https?:\/\//.test(adresa)) { hlaska.textContent = "Zadajte odkaz, ktorý začína na http:// alebo https://."; return; }
          pridaj({ id: Date.now().toString(36), typ: "url", url: adresa, poznamka: poznamka.value.trim(), cas: new Date().toISOString() });
        } }, "Pridať odkaz"),
        el("button", { className: "hlavne", onclick: () => {
          const subory = [...fotky.files];
          if (!subory.length) { hlaska.textContent = "Najprv vyberte fotky."; return; }
          const id = Date.now().toString(36);
          const cesty = subory.map((_, n) => `fronta/${id}-${n + 1}.jpg`);
          pridaj({ id, typ: "foto", fotky: cesty, poznamka: poznamka.value.trim(), cas: new Date().toISOString() }, async () => {
            for (const [n, subor] of subory.entries()) {
              hlaska.textContent = `Nahrávam fotku ${n + 1} z ${subory.length}…`;
              await github(GH.udaje, "/contents/" + cesty[n], {
                method: "PUT", body: JSON.stringify({ message: "Fotka receptu", content: await zmensiFotku(subor) })
              });
            }
          });
        } }, "Nahrať fotky")
      )
    ),
    hlaska, zoznam,
    el("p", {}, el("a", { href: "#/" }, "Späť na recepty"))
  );
  vykresli();
  try {
    polozky = (await citajSubor(GH.udaje, FRONTA)).data ?? [];
    vykresli();
  } catch (chyba) {
    hlaska.textContent = "Zoznam sa nepodarilo načítať: " + chyba.message;
  }
}
