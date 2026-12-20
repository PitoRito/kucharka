"use strict";

const obsah = document.getElementById("obsah");
let recepty = [];
let zalozky = [];
let chybajuce = 0; // recepty, ktoré sa nepodarilo stiahnuť
let verzie = []; // skupiny receptov na to isté jedlo
const filter = { text: "", stitky: new Set(), zalozka: "", oblubene: false, vyskusane: false, nevyskusane: false, petra: false };
let zamokObrazovky = null;
let rezimVarenia = false;
const odskrtnute = {}; // odškrtnuté riadky receptov, kým je stránka otvorená

/* ---------- úložisko v prehliadači ---------- */

function nacitaj(kluc, predvolene) {
  try {
    return JSON.parse(localStorage.getItem("kucharka." + kluc)) ?? predvolene;
  } catch {
    return predvolene;
  }
}

function uloz(kluc, hodnota) {
  localStorage.setItem("kucharka." + kluc, JSON.stringify(hodnota));
  if (kluc === "nakup" || kluc === "kupene") {
    uloz("casy", { ...nacitaj("casy", {}), [kluc]: Date.now() });
    naplanujSync();
  }
}

const mojeUdaje = (id) => nacitaj("moje", {})[id] ?? {};

// Petrine označenia, ktoré vidia všetci (súbor assets/petra.json). Obľúbené a komentáre pre Claude v ňom nie sú.
let petra = {};

function verejnaCast(moje) {
  const vysledok = {};
  if (moje.vyskusane) vysledok.vyskusane = true;
  if (moje.hodnotenie) vysledok.hodnotenie = moje.hodnotenie;
  if (moje.poznamka?.trim()) vysledok.poznamka = moje.poznamka.trim();
  return vysledok;
}

// Prihlásená majiteľka vidí svoje zmeny hneď, ostatní to, čo je zverejnené.
const petrine = (id) => (prihlasena() ? verejnaCast(mojeUdaje(id)) : petra[id] ?? {});

function ulozMoje(id, zmena) {
  const vsetko = nacitaj("moje", {});
  const casy = { ...vsetko[id]?._t };
  for (const pole of Object.keys(zmena)) casy[pole] = Date.now();
  vsetko[id] = { ...vsetko[id], ...zmena, _t: casy };
  uloz("moje", vsetko);
  naplanujSync();
}

/* ---------- pomocné funkcie ---------- */

// Text sa vkladá vždy ako textový uzol, nikdy ako HTML.
function el(znacka, vlastnosti = {}, ...deti) {
  const prvok = document.createElement(znacka);
  for (const [nazov, hodnota] of Object.entries(vlastnosti)) {
    if (hodnota === undefined || hodnota === null) continue;
    if (nazov.startsWith("on")) prvok.addEventListener(nazov.slice(2), hodnota);
    else if (nazov in prvok) prvok[nazov] = hodnota;
    else prvok.setAttribute(nazov, hodnota);
  }
  prvok.append(...deti.flat().filter((d) => d !== null && d !== undefined && d !== false));
  return prvok;
}

// Hľadanie bez ohľadu na diakritiku: "cucoriedky" nájde "čučoriedky".
const bezDiakritiky = (t) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const cislo = (n) => n.toLocaleString("sk-SK", { maximumFractionDigits: 2 });

function mnozstvo(p, nasobok) {
  if (p.mnozstvo === undefined) return "";
  let text = cislo(p.mnozstvo * nasobok);
  if (p.mnozstvoDo !== undefined) text += "–" + cislo(p.mnozstvoDo * nasobok);
  return p.jednotka ? text + " " + p.jednotka : text;
}

const polozkyReceptu = (r) => r.ingrediencie.flatMap((s) => s.polozky);
const celkovyCas = (r) => (r.casPripravy ?? 0) + (r.casVarenia ?? 0);

function pole(popis, prvok) {
  return el("label", {}, popis + " ", prvok);
}

// "[karamelom](recept:karamel)" sa zmení na odkaz; kým recept neexistuje, ostane z neho len text.
function sOdkazmi(text) {
  return text.split(/(\[[^\]]+\]\(recept:[a-z0-9-]+\))/).map((cast) => {
    const odkaz = cast.match(/^\[([^\]]+)\]\(recept:([a-z0-9-]+)\)$/);
    if (!odkaz) return cast;
    const [, popis, id] = odkaz;
    return recepty.some((r) => r.id === id) ? el("a", { href: "#/recept/" + id }, popis) : popis;
  });
}

const SYMBOLY = {
  "Dezerty": "🍨", "Krémy a plnky": "🧁", "Polevy a ganache": "🍫", "Hlavné jedlá": "🍽️", "Koláče a torty": "🍰", "Nápoje": "🍹", "Omáčky a prílohy": "🥣",
  "Pečivo a cestá": "🍞", "Pizza": "🍕", "Polievky": "🍲", "Raňajky a večere": "🥗",
  "Sladké jedlá": "🥞", "Vianočné pečivo": "🎄"
};

// Prednosť má vlastná fotka, potom ilustrácia, inak symbol kategórie.
function nahlad(r) {
  const cesta = r.fotky?.[0] ?? r.obrazok;
  return cesta
    ? el("img", { className: "nahlad", src: cesta, alt: "", loading: "lazy" })
    : el("span", { className: "nahlad symbol", "aria-hidden": "true" }, SYMBOLY[r.kategoria] ?? "🍴");
}

function galeria(r) {
  const fotky = r.fotky ?? [];
  if (!fotky.length && !r.obrazok) return "";
  if (!fotky.length) {
    return el("figure", {}, el("img", { className: "foto", src: r.obrazok, alt: r.nazov }),
      el("figcaption", { className: "tlmeny" }, "Ilustračný obrázok vytvorený umelou inteligenciou."));
  }
  return el("div", { className: "galeria" }, fotky.map((cesta, i) =>
    el("a", { href: cesta, target: "_blank" },
      el("img", { className: "foto", src: cesta, alt: `${r.nazov}, fotka ${i + 1}`, loading: "lazy" }))));
}

// Štítky receptu spolu s tými, ktoré si pridala používateľka.
const stitkyReceptu = (r) => [...new Set([...r.stitky, ...(mojeUdaje(r.id).stitky ?? [])])];
const vsetkyStitky = () => [...new Set(recepty.flatMap(stitkyReceptu))].sort((a, b) => a.localeCompare(b, "sk"));

function blokStitkov(r) {
  const blok = el("div", { className: "stitky" });
  function prekresli(pisat) {
    const vlastne = mojeUdaje(r.id).stitky ?? [];
    const vstup = el("input", { type: "text", className: "novy-stitok", placeholder: "+ štítok", "aria-label": "Pridať štítok" });
    vstup.setAttribute("list", "zname-stitky");
    const pridaj = () => {
      const novy = vstup.value.trim().toLowerCase();
      if (!novy) return;
      if (!stitkyReceptu(r).includes(novy)) ulozMoje(r.id, { stitky: [...vlastne, novy] });
      prekresli(true);
    };
    vstup.addEventListener("keydown", (e) => { if (e.key === "Enter") pridaj(); });
    blok.replaceChildren(
      ...r.stitky.map((s) => el("span", { className: "stitok" }, s)),
      ...vlastne.filter((s) => !r.stitky.includes(s)).map((s) => el("button", {
        className: "vlastny", title: "Odobrať štítok", "aria-label": `Odobrať štítok ${s}`,
        onclick: () => { ulozMoje(r.id, { stitky: vlastne.filter((x) => x !== s) }); prekresli(); }
      }, s + " ✕")),
      vstup,
      el("button", { onclick: pridaj }, "Pridať"),
      el("datalist", { id: "zname-stitky" }, vsetkyStitky().map((s) => el("option", { value: s })))
    );
    if (pisat) vstup.focus();
  }
  prekresli();
  return blok;
}

/* ---------- zoznam receptov ---------- */

function vyhovuje(r) {
  if (filter.zalozka && !r.zalozky.includes(filter.zalozka)) return false;
  if (filter.oblubene && !mojeUdaje(r.id).oblubene) return false;
  if (filter.vyskusane && !mojeUdaje(r.id).vyskusane) return false;
  if (filter.nevyskusane && mojeUdaje(r.id).vyskusane) return false;
  if (filter.petra && !petrine(r.id).vyskusane) return false;
  const stitky = stitkyReceptu(r);
  if (![...filter.stitky].every((s) => stitky.includes(s))) return false;
  const kde = bezDiakritiky(
    [r.nazov, r.popis ?? "", r.kategoria, ...stitky, ...polozkyReceptu(r).map((p) => p.nazov)].join(" ")
  );
  return bezDiakritiky(filter.text).split(/\s+/).every((slovo) => kde.includes(slovo));
}

function karta(r) {
  const moje = mojeUdaje(r.id);
  const info = [r.kategoria, r.casPripravy && r.casVarenia ? celkovyCas(r) + " min" : r.casVarenia ? `varenie/pečenie ${r.casVarenia} min` : null, r.narocnost,
    moje.hodnotenie ? "★".repeat(moje.hodnotenie) : null].filter(Boolean);
  return el("a", { className: "karta", href: "#/recept/" + r.id },
    nahlad(r),
    el("div", {},
      el("h2", {}, (moje.oblubene ? "❤ " : "") + (moje.vyskusane ? "✓ " : "") + r.nazov),
      r.odporucanie ? el("p", { className: "odporucanie" }, "★ Odporúčanie od Claude") : null,
      !prihlasena() && petrine(r.id).vyskusane ? el("p", { className: "petra-stitok" }, "✓ Petra odskúšala") : null,
      el("p", { className: "tlmeny" }, info.join(" · ")),
      el("div", { className: "stitky" }, stitkyReceptu(r).map((s) => el("span", { className: "stitok" }, s)))
    )
  );
}

function zobrazZoznam() {
  const vysledky = el("div", { className: "mriezka" });
  const pocet = el("p", { className: "tlmeny", "aria-live": "polite" });

  function prekresli() {
    const najdene = recepty.filter(vyhovuje);
    vysledky.replaceChildren(...najdene.map(karta));
    pocet.textContent = (najdene.length
      ? `Zobrazené recepty: ${najdene.length} z ${recepty.length}`
      : "Nič sa nenašlo. Skúste zrušiť niektorý filter.") +
      (chybajuce ? ` (Nenačítané: ${chybajuce}, obnovte stránku.)` : "");
  }

  const stitky = vsetkyStitky();
  filter.stitky.forEach((s) => { if (!stitky.includes(s)) filter.stitky.delete(s); });

  // Štítok patrí do každej skupiny, v ktorej ho má aspoň jeden recept.
  const tlacidlaStitkov = [];
  const stitkySkupiny = (patri) => stitky.filter((s) => recepty.some((r) => patri(r) && stitkyReceptu(r).includes(s)));
  const sladke = stitkySkupiny((r) => r.zalozky.includes("Sladké"));
  const slane = stitkySkupiny((r) => r.zalozky.includes("Slané"));
  const ostatne = stitky.filter((s) => !sladke.includes(s) && !slane.includes(s));
  const skupiny = el("div", {});

  function tlacidloStitku(s) {
    const tlacidlo = el("button", {
      "aria-pressed": String(filter.stitky.has(s)),
      onclick: () => {
        if (!filter.stitky.delete(s)) filter.stitky.add(s);
        tlacidlaStitkov.filter(([n]) => n === s)
          .forEach(([, b]) => b.setAttribute("aria-pressed", String(filter.stitky.has(s))));
        prekresli();
      }
    }, s);
    tlacidlaStitkov.push([s, tlacidlo]);
    return tlacidlo;
  }

  // Pri záložke Sladké alebo Slané sa ukážu len jej štítky.
  function prekresliStitky() {
    const vybrana = ["Sladké", "Slané"].includes(filter.zalozka) ? filter.zalozka : "";
    tlacidlaStitkov.length = 0;
    skupiny.replaceChildren(...[["Sladké", sladke], ["Slané", slane], ["Ostatné", ostatne]]
      .filter(([nazov, zoznam]) => zoznam.length && (!vybrana || nazov === vybrana))
      .map(([nazov, zoznam]) => el("div", { className: "stitky" },
        el("strong", { className: "skupina-stitkov" }, nazov), zoznam.map(tlacidloStitku))));
  }

  const prepinace = {};
  function prepinacVyskusane(kluc, opacny, napis) {
    prepinace[kluc] = el("button", {
      "aria-pressed": String(filter[kluc]),
      onclick: () => {
        filter[kluc] = !filter[kluc];
        if (filter[kluc]) filter[opacny] = false;
        for (const [k, b] of Object.entries(prepinace)) b.setAttribute("aria-pressed", String(filter[k]));
        prekresli();
      }
    }, napis);
    return prepinace[kluc];
  }

  const lista = el("div", { className: "zalozky", role: "group", "aria-label": "Záložky" },
    ["", ...zalozky].map((z) => el("button", {
      "aria-pressed": String(filter.zalozka === z),
      onclick: (e) => {
        filter.zalozka = z;
        const skryte = z === "Sladké" ? sladke : z === "Slané" ? slane : null;
        if (skryte) filter.stitky.forEach((s) => { if (!skryte.includes(s)) filter.stitky.delete(s); });
        prekresliStitky();
        lista.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.target)));
        prekresli();
      }
    }, z || "Všetko"))
  );

  obsah.replaceChildren(
    lista,
    el("input", {
      type: "search", value: filter.text, placeholder: "Hľadať názov, ingredienciu alebo štítok…",
      "aria-label": "Hľadať recept",
      oninput: (e) => { filter.text = e.target.value; prekresli(); }
    }),
    el("div", { className: "filtre" },
      el("button", {
        "aria-pressed": String(filter.oblubene),
        onclick: (e) => {
          filter.oblubene = !filter.oblubene;
          e.target.setAttribute("aria-pressed", String(filter.oblubene));
          prekresli();
        }
      }, "❤ Obľúbené"),
      prepinacVyskusane("vyskusane", "nevyskusane", "✓ Vyskúšané"),
      el("button", {
        "aria-pressed": String(filter.petra),
        onclick: (e) => {
          filter.petra = !filter.petra;
          e.target.setAttribute("aria-pressed", String(filter.petra));
          prekresli();
        }
      }, "✓ Petra odskúšala"),
      prepinacVyskusane("nevyskusane", "vyskusane", "Nevyskúšané"),
      prihlasena() ? el("button", { onclick: () => { location.hash = "#/novy"; } }, "+ Nový recept") : null,
      prihlasena() ? el("button", { onclick: () => { location.hash = "#/fronta"; } }, "+ Z odkazu alebo fotky") : null
    ),
    skupiny,
    pocet,
    vysledky
  );
  prekresliStitky();
  prekresli();
}

/* ---------- jeden recept ---------- */

async function prepniVarenie(tlacidlo) {
  rezimVarenia = !rezimVarenia;
  tlacidlo.setAttribute("aria-pressed", String(rezimVarenia));
  obsah.classList.toggle("varenie", rezimVarenia);
  if (rezimVarenia) await zamkniObrazovku();
  else await uvolniObrazovku();
}

async function zamkniObrazovku() {
  try {
    zamokObrazovky = await navigator.wakeLock?.request("screen");
  } catch {
    zamokObrazovky = null; // napr. pri slabej batérii
  }
}

async function uvolniObrazovku() {
  await zamokObrazovky?.release();
  zamokObrazovky = null;
}

// Prehliadač zámok uvoľní po prepnutí do inej aplikácie.
document.addEventListener("visibilitychange", () => {
  if (rezimVarenia && document.visibilityState === "visible") zamkniObrazovku();
});

function odskrtavaci(text) {
  return el("li", {}, el("label", {}, el("input", { type: "checkbox" }), el("span", {}, text)));
}

// Čo o recepte zverejnila Petra: vyskúšané, hodnotenie a komentár.
function petrinBlok(r) {
  const blok = el("section", { className: "petra" });
  function prekresli() {
    const p = petrine(r.id);
    const casti = [
      p.vyskusane ? el("p", {}, "✓ Petra odskúšala") : null,
      p.hodnotenie ? el("p", {}, `Petra dala ${"★".repeat(p.hodnotenie)}${"☆".repeat(5 - p.hodnotenie)}`) : null,
      p.poznamka ? [el("h3", {}, "Komentár od Petry"), el("p", { className: "komentar-petry" }, p.poznamka)] : null
    ].flat().filter(Boolean);
    blok.replaceChildren(...(casti.length ? [el("h2", {}, "Petra o tomto recepte"), ...casti] : []));
  }
  prekresli();
  blok.obnov = prekresli;
  return blok;
}

function mojBlok(r, poZmene) {
  const blok = el("section", { className: "moje" });
  function prekresli() {
    const moje = mojeUdaje(r.id);
    const zmen = (zmena) => { ulozMoje(r.id, zmena); prekresli(); poZmene?.(); };
    blok.replaceChildren(...[
      el("h2", {}, "Moje poznámky"),
      el("div", { className: "akcie" },
        el("button", { "aria-pressed": String(!!moje.oblubene), onclick: () => zmen({ oblubene: !moje.oblubene }) }, "❤ Obľúbené"),
        el("button", { "aria-pressed": String(!!moje.vyskusane), onclick: () => zmen({ vyskusane: !moje.vyskusane }) }, "✓ Vyskúšané"),
        el("span", { className: "hviezdy" }, [1, 2, 3, 4, 5].map((n) =>
          el("button", {
            "aria-label": `Hodnotenie ${n} z 5`,
            onclick: () => zmen({ hodnotenie: moje.hodnotenie === n ? 0 : n })
          }, n <= (moje.hodnotenie ?? 0) ? "★" : "☆")
        ))
      ),
      el("textarea", {
        rows: 3, value: moje.poznamka ?? "", placeholder: "Čo nabudúce zmeniť, komu chutilo…",
        "aria-label": "Poznámka k receptu",
        oninput: (e) => { ulozMoje(r.id, { poznamka: e.target.value }); poZmene?.(); }
      }),
      el("p", { className: "tlmeny" }, prihlasena()
        ? "Vyskúšané, hodnotenie a poznámka sú verejné: všetci ich uvidia ako Petrine. Obľúbené a komentár pre Claude zostávajú súkromné."
        : "Obľúbené, vyskúšané, hodnotenie aj poznámku vidíte iba vy."),
      prihlasena() ? [
        el("h3", {}, "Komentár pre Claude"),
        el("textarea", {
          rows: 3, value: moje.komentar ?? "", placeholder: "Čo mám v tomto recepte zmeniť alebo doplniť?",
          "aria-label": "Komentár pre Claude",
          oninput: (e) => ulozMoje(r.id, { komentar: e.target.value })
        }),
        el("p", { className: "tlmeny" }, "Komentáre vybavím, keď mi v chate napíšete „spracuj komentáre“."),
        el("p", { className: "tlmeny stav-sync", "aria-live": "polite" }, stavSync)
      ] : el("p", { className: "tlmeny" }, "Uložené iba v tomto prehliadači. Synchronizáciu zapnete v časti Nastavenia.")
    ].flat());
  }
  prekresli();
  return blok;
}

// Odkazy na ostatné recepty na to isté jedlo.
function blokVerzii(r) {
  const skupina = verzie.find((s) => s.verzie.includes(r.id) || s.odporucany === r.id);
  if (!skupina) return "";
  const ine = [skupina.odporucany, ...skupina.verzie]
    .filter((id) => id && id !== r.id)
    .map((id) => recepty.find((x) => x.id === id))
    .filter(Boolean);
  if (!ine.length) return "";
  return el("section", { className: "verzie" },
    el("h2", {}, `Iné verzie: ${skupina.nazov}`),
    el("ul", {}, ine.map((x) => el("li", {},
      x.odporucanie ? el("span", { className: "odporucanie" }, "★ Odporúčanie od Claude: ") : null,
      el("a", { href: "#/recept/" + x.id }, x.nazov),
      x.odporucanie || !x.zdroj ? null : el("span", { className: "tlmeny" }, ` – ${x.zdroj.nazov}`)))));
}

function zobrazRecept(id) {
  const r = recepty.find((x) => x.id === id);
  if (!r) {
    obsah.replaceChildren(el("p", {}, "Recept sa nenašiel. ", el("a", { href: "#/" }, "Späť na recepty")));
    return;
  }

  let porcie = nacitaj("nakup", {})[r.id] ?? r.porcie;
  const ingrediencie = el("div");
  const petrinBlokEl = petrinBlok(r);

  function prekresliIngrediencie() {
    const zaskrtnute = [...ingrediencie.querySelectorAll("input")].map((i) => i.checked);
    ingrediencie.replaceChildren(...r.ingrediencie.flatMap((skupina) => [
      skupina.skupina ? el("h3", {}, skupina.skupina) : "",
      el("ul", { className: "zoznam" }, skupina.polozky.map((p) =>
        odskrtavaci([mnozstvo(p, porcie / r.porcie), p.nazov].filter(Boolean).join(" ") +
          (p.poznamka ? ` (${p.poznamka})` : ""))
      ))
    ]));
    ingrediencie.querySelectorAll("input").forEach((i, n) => { i.checked = !!zaskrtnute[n]; });
  }

  const doNakupu = el("button", { className: "hlavne" });
  const popisNakupu = () => {
    doNakupu.textContent = r.id in nacitaj("nakup", {}) ? "Odobrať z nákupu" : "Pridať do nákupu";
  };
  doNakupu.addEventListener("click", () => {
    const nakup = nacitaj("nakup", {});
    if (r.id in nakup) delete nakup[r.id];
    else nakup[r.id] = porcie;
    uloz("nakup", nakup);
    popisNakupu();
    pocitadlo();
  });
  popisNakupu();

  const casy = [
    r.casPripravy ? `Príprava: ${r.casPripravy} min` : null,
    r.casVarenia ? `Varenie/pečenie: ${r.casVarenia} min` : null,
    r.narocnost ? `Náročnosť: ${r.narocnost}` : null
  ].filter(Boolean).join(" · ");

  const zdroj = r.zdroj && el("p", { className: "tlmeny" }, "Zdroj: ",
    /^https?:\/\//.test(r.zdroj.url ?? "")
      ? el("a", { href: r.zdroj.url, target: "_blank", rel: "noopener noreferrer" }, r.zdroj.nazov)
      : r.zdroj.nazov);

  obsah.replaceChildren(
    el("h1", {}, r.nazov),
    r.odporucanie ? el("p", { className: "odporucanie" },
      "★ Odporúčanie od Claude – zostavené z verzií v kuchárke, nevyskúšané v kuchyni.") : "",
    r.popis ? el("p", {}, r.popis) : "",
    el("p", { className: "tlmeny" }, casy),
    blokStitkov(r),
    galeria(r),
    el("div", { className: "akcie" },
      el("button", { "aria-pressed": "false", onclick: (e) => prepniVarenie(e.target) }, "👩‍🍳 Režim varenia"),
      doNakupu,
      el("button", { onclick: () => window.print() }, "Tlačiť"),
      prihlasena() ? el("button", { onclick: () => { location.hash = "#/upravit/" + r.id; } }, "✎ Upraviť") : null
    ),
    el("div", { className: "porcie" },
      pole(r.jednotkaPorcii ?? "Porcie:", el("input", {
        type: "number", min: 1, step: 1, value: porcie,
        oninput: (e) => {
          const nove = Number(e.target.value);
          if (!(nove > 0)) return;
          porcie = nove;
          prekresliIngrediencie();
          const nakup = nacitaj("nakup", {});
          if (r.id in nakup) { nakup[r.id] = porcie; uloz("nakup", nakup); }
        }
      }))
    ),
    el("div", { className: "stlpce" },
      el("section", {}, el("h2", {}, "Ingrediencie"), ingrediencie),
      el("section", {},
        el("h2", {}, "Postup"),
        el("ul", { className: "zoznam" }, r.postup.map((krok, i) =>
          el("li", {}, el("label", {},
            el("input", { type: "checkbox" }),
            el("span", {}, el("span", { className: "krok-cislo" }, `${i + 1}.`), sOdkazmi(krok))))
        )),
        r.tipy?.length ? [el("h2", {}, "Tipy"), el("ul", {}, r.tipy.map((t) => el("li", {}, sOdkazmi(t))))] : null
      )
    ),
    zdroj || "",
    blokVerzii(r),
    petrinBlokEl,
    mojBlok(r, () => petrinBlokEl.obnov())
  );
  prekresliIngrediencie();

  const stav = (odskrtnute[r.id] ??= new Set());
  const policka = () => [...obsah.querySelectorAll(".stlpce input")];
  policka().forEach((p, i) => { p.checked = stav.has(i); });
  obsah.querySelector(".stlpce").addEventListener("change", (e) => {
    const i = policka().indexOf(e.target);
    if (e.target.checked) stav.add(i);
    else stav.delete(i);
  });
}

/* ---------- nákupný zoznam ---------- */

// Spočíta rovnaké ingrediencie s rovnakou jednotkou.
function zlozNakup(nakup) {
  const spolu = new Map();
  for (const [id, porcie] of Object.entries(nakup)) {
    const r = recepty.find((x) => x.id === id);
    if (!r) continue;
    for (const p of polozkyReceptu(r)) {
      const kluc = `${bezDiakritiky(p.nazov)}|${p.jednotka ?? ""}|${p.mnozstvo === undefined}`;
      const polozka = spolu.get(kluc) ?? { nazov: p.nazov, jednotka: p.jednotka };
      if (p.mnozstvo !== undefined) {
        // Pri rozsahu sa nakupuje horná hranica.
        polozka.mnozstvo = (polozka.mnozstvo ?? 0) + (p.mnozstvoDo ?? p.mnozstvo) * porcie / r.porcie;
      }
      spolu.set(kluc, polozka);
    }
  }
  return [...spolu.entries()].sort((a, b) => a[1].nazov.localeCompare(b[1].nazov, "sk"));
}

function zobrazNakup() {
  const nakup = nacitaj("nakup", {});
  const vybrane = recepty.filter((r) => r.id in nakup);
  if (!vybrane.length) {
    obsah.replaceChildren(el("h1", {}, "Nákupný zoznam"),
      el("p", {}, "Zoznam je prázdny. Otvorte recept a kliknite na „Pridať do nákupu“."));
    return;
  }
  const kupene = new Set(nacitaj("kupene", []));
  const polozky = zlozNakup(nakup);
  const textPolozky = (p) => [mnozstvo(p, 1), p.nazov].filter(Boolean).join(" ");

  obsah.replaceChildren(
    el("h1", {}, "Nákupný zoznam"),
    el("ul", {}, vybrane.map((r) => el("li", {},
      el("a", { href: "#/recept/" + r.id }, r.nazov), ` – ${r.jednotkaPorcii ?? "Porcie:"} ${nakup[r.id]} `,
      el("button", {
        "aria-label": `Odobrať ${r.nazov}`,
        onclick: () => { delete nakup[r.id]; uloz("nakup", nakup); pocitadlo(); zobrazNakup(); }
      }, "✕")
    ))),
    el("ul", { className: "zoznam" }, polozky.map(([kluc, p]) => el("li", {}, el("label", {},
      el("input", {
        type: "checkbox", checked: kupene.has(kluc),
        onchange: (e) => {
          if (e.target.checked) kupene.add(kluc);
          else kupene.delete(kluc);
          uloz("kupene", [...kupene]);
        }
      }),
      el("span", {}, textPolozky(p))
    )))),
    el("div", { className: "akcie" },
      el("button", {
        className: "hlavne",
        onclick: async (e) => {
          const text = polozky.filter(([k]) => !kupene.has(k)).map(([, p]) => textPolozky(p)).join("\n");
          try {
            await navigator.clipboard.writeText(text);
            e.target.textContent = "Skopírované";
          } catch {
            e.target.textContent = "Kopírovanie zlyhalo";
          }
        }
      }, "Kopírovať nekúpené"),
      el("button", {
        onclick: () => {
          if (!confirm("Vymazať celý nákupný zoznam?")) return;
          uloz("nakup", {}); uloz("kupene", []); pocitadlo(); zobrazNakup();
        }
      }, "Vymazať zoznam")
    )
  );
}

function pocitadlo() {
  const n = Object.keys(nacitaj("nakup", {})).length;
  document.getElementById("pocet-nakup").textContent = n ? `(${n})` : "";
}

/* ---------- záloha osobných údajov ---------- */

function zobrazZalohu() {
  const stav = el("p", { "aria-live": "polite" });
  obsah.replaceChildren(
    el("h1", {}, "Nastavenia"),
    blokSynchronizacie(),
    el("h2", {}, "Záloha do súboru"),
    el("p", {}, "Obľúbené, hodnotenia, poznámky, vlastné štítky a nákupný zoznam si môžete uložiť aj do súboru."),
    el("div", { className: "akcie" },
      el("button", {
        className: "hlavne",
        onclick: () => {
          const data = { moje: nacitaj("moje", {}), nakup: nacitaj("nakup", {}), kupene: nacitaj("kupene", []) };
          const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
          el("a", { href: url, download: "kucharka-zaloha.json" }).click();
          URL.revokeObjectURL(url);
        }
      }, "Stiahnuť zálohu")
    ),
    el("p", {}, pole("Nahrať zálohu (prepíše údaje v tomto prehliadači):", el("input", {
      type: "file", accept: "application/json",
      onchange: async (e) => {
        try {
          const data = JSON.parse(await e.target.files[0].text());
          if (!data.moje || !data.nakup || !Array.isArray(data.kupene)) throw new Error("format");
          for (const kluc of ["moje", "nakup", "kupene"]) uloz(kluc, data[kluc]);
          pocitadlo();
          naplanujSync();
          stav.textContent = "Záloha je nahratá.";
        } catch {
          stav.textContent = "Tento súbor nie je záloha kuchárky.";
        }
      }
    }))),
    stav
  );
}

/* ---------- smerovanie a štart ---------- */

// pozicia = true: len prekresliť po synchronizácii, bez posunu na začiatok.
function smeruj(pozicia) {
  if (pozicia === true && /^#\/(upravit|novy)/.test(location.hash)) return;
  rezimVarenia = false;
  uvolniObrazovku();
  obsah.classList.remove("varenie");
  const [stranka, id] = location.hash.replace(/^#\/?/, "").split("/");
  document.querySelectorAll("[data-nav]").forEach((a) =>
    a.classList.toggle("aktivny", a.dataset.nav === (stranka === "nakup" || stranka === "zaloha" ? stranka : "recepty")));
  if (stranka === "recept") zobrazRecept(id);
  else if (stranka === "nakup") zobrazNakup();
  else if (stranka === "zaloha") zobrazZalohu();
  else if (stranka === "upravit") zobrazUpravu(id);
  else if (stranka === "novy") zobrazUpravu();
  else if (stranka === "fronta") zobrazFrontu();
  else zobrazZoznam();
  if (pozicia !== true) window.scrollTo(0, 0);
}

// GitHub Pages občas na chvíľu odmietne požiadavku (503, 429), preto sa skúša znova.
async function nacitajJson(cesta) {
  for (let pokus = 1; ; pokus++) {
    const odpoved = await fetch(cesta, { cache: "no-cache" }).catch(() => null);
    if (odpoved?.ok) return odpoved.json();
    const docasne = !odpoved || odpoved.status === 429 || odpoved.status >= 500;
    if (!docasne || pokus === 4) throw new Error(`${cesta}: ${odpoved?.status ?? "bez spojenia"}`);
    await new Promise((hotovo) => setTimeout(hotovo, pokus * 700));
  }
}

// Recepty sa sťahujú po niekoľkých naraz. Ktorý sa nepodarí, ten sa vynechá a ostatné sa ukážu.
async function nacitajRecepty(idcka) {
  const hotove = [];
  const rad = [...idcka];
  let chyba = null;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (rad.length) {
      try {
        hotove.push(await nacitajJson(`recipes/${rad.shift()}.json`));
      } catch (e) {
        chyba = e;
      }
    }
  }));
  if (!hotove.length && chyba) throw chyba;
  return hotove;
}

async function start() {
  try {
    zalozky = await nacitajJson("assets/zalozky.json");
    verzie = await nacitajJson("assets/verzie.json");
    petra = await nacitajJson("assets/petra.json").catch(() => ({}));
    const idcka = await nacitajJson("recipes/index.json");
    recepty = await nacitajRecepty(idcka);
    chybajuce = idcka.length - recepty.length;
    recepty.sort((a, b) => a.nazov.localeCompare(b.nazov, "sk"));
    pouziUpravy();
  } catch (chyba) {
    obsah.replaceChildren(el("p", {}, "Recepty sa nepodarilo načítať: " + chyba.message));
    return;
  }
  window.addEventListener("hashchange", () => smeruj());
  pocitadlo();
  smeruj();
  synchronizuj();
}

start();
