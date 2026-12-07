/* NAOS-9 — la voix locale (Piper, voix Siwis), dans un worker pour ne pas figer la scène.
   Facultative : le lecteur la choisit dans le menu. Elle télécharge une seule fois environ 90 Mo
   (modèle Siwis, dictionnaire de prononciation, moteur ONNX), gardés dans le stockage du navigateur.
   Le nom du cache ne commence pas par « naos9- » : sw.js efface ces caches-là à chaque mise à jour. */
"use strict";
var ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/";
var PHON = "https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize";
var MODELE = "https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx";
var CACHE = "piper-naos-v1";
var FICHIERS = [MODELE, MODELE + ".json", PHON + ".data", PHON + ".wasm", ORT + "ort-wasm-simd.wasm"];

importScripts(ORT + "ort.wasm.min.js", PHON + ".js");

var session = null, config = null, blobs = {};

function enCache(url) { return caches.open(CACHE).then(function (c) { return c.match(url); }); }

function pret() {
  return Promise.all(FICHIERS.map(enCache)).then(function (r) { return r.every(Boolean); }).catch(function () { return false; });
}

/* Téléchargement avec progression ; chaque fichier n'est rangé qu'une fois complet. */
function telecharger() {
  var total = 0, charge = 0, tailles = {};
  return caches.open(CACHE).then(function (cache) {
    return FICHIERS.reduce(function (suite, url) {
      return suite.then(function () {
        return cache.match(url).then(function (deja) {
          if (deja) return;
          return fetch(url).then(function (rep) {
            if (!rep.ok) throw new Error("HTTP " + rep.status + " sur " + url.split("/").pop());
            var taille = +(rep.headers.get("Content-Length") || 0);
            tailles[url] = taille; total = Object.keys(tailles).reduce(function (s, k) { return s + tailles[k]; }, 0);
            var lecteur = rep.body.getReader(), morceaux = [];
            function lire() {
              return lecteur.read().then(function (r) {
                if (r.done) return;
                morceaux.push(r.value); charge += r.value.length;
                postMessage({ type: "progres", charge: charge, fichier: url.split("/").pop() });
                return lire();
              });
            }
            return lire().then(function () {
              var corps = new Blob(morceaux, { type: rep.headers.get("Content-Type") || "application/octet-stream" });
              return cache.put(url, new Response(corps, { headers: { "Content-Type": corps.type } }));
            });
          });
        });
      });
    }, Promise.resolve());
  });
}

function blobUrl(url) {
  if (blobs[url]) return Promise.resolve(blobs[url]);
  return enCache(url).then(function (r) {
    if (!r) throw new Error("fichier absent : " + url.split("/").pop());
    return r.blob();
  }).then(function (b) { blobs[url] = URL.createObjectURL(b); return blobs[url]; });
}

/* Le modèle et le moteur, chargés une seule fois par session. */
function charger() {
  if (session) return Promise.resolve();
  return blobUrl(ORT + "ort-wasm-simd.wasm").then(function (w) {
    ort.env.wasm.numThreads = 1;                       // pas d'isolation cross-origin sur GitHub Pages
    ort.env.wasm.wasmPaths = { "ort-wasm-simd.wasm": w };
    return Promise.all([enCache(MODELE + ".json").then(function (r) { return r.json(); }),
                        enCache(MODELE).then(function (r) { return r.arrayBuffer(); })]);
  }).then(function (r) {
    config = r[0];
    return ort.InferenceSession.create(r[1], { executionProviders: ["wasm"] });
  }).then(function (s) { session = s; });
}

/* Texte → identifiants de phonèmes (eSpeak, français). Une instance neuve à chaque phrase : elle est rapide. */
function phonemes(texte) {
  return Promise.all([blobUrl(PHON + ".wasm"), blobUrl(PHON + ".data")]).then(function (u) {
    return new Promise(function (ok, ko) {
      createPiperPhonemize({
        print: function (ligne) { try { ok(JSON.parse(ligne).phoneme_ids); } catch (e) { ko(e); } },
        printErr: function () {},
        locateFile: function (f) { return /\.wasm$/.test(f) ? u[0] : /\.data$/.test(f) ? u[1] : f; }
      }).then(function (m) {
        m.callMain(["-l", (config.espeak && config.espeak.voice) || "fr", "--input",
                    JSON.stringify([{ text: texte }]), "--espeak_data", "/espeak-ng-data"]);
      }, ko);
    });
  });
}

/* vitesse > 1 : plus vite. Piper règle la durée (length_scale) sans changer la hauteur de la voix. */
function dire(texte, vitesse) {
  return charger().then(function () { return phonemes(texte); }).then(function (ids) {
    var inf = config.inference || {}, duree = (inf.length_scale || 1) / (vitesse || 1);
    var entrees = {
      input: new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor("float32", Float32Array.from([inf.noise_scale || 0.667, duree, inf.noise_w || 0.8]), [3])
    };
    if (config.num_speakers > 1) entrees.sid = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
    return session.run(entrees);
  }).then(function (sortie) {
    var pcm = new Float32Array(sortie.output.data);
    return { pcm: pcm, sr: config.audio.sample_rate };
  });
}

onmessage = function (ev) {
  var m = ev.data || {};
  var repondre = function (corps, transfert) { postMessage(Object.assign({ id: m.id }, corps), transfert || []); };
  var erreur = function (e) { repondre({ erreur: String(e && e.message || e) }); };
  if (m.type === "etat") pret().then(function (p) { repondre({ pret: p }); }, erreur);
  else if (m.type === "telecharger") telecharger().then(function () { return charger(); }).then(function () { repondre({ pret: true }); }, erreur);
  else if (m.type === "dire") dire(m.texte, m.vitesse).then(function (r) { repondre({ pcm: r.pcm, sr: r.sr }, [r.pcm.buffer]); }, erreur);
  else if (m.type === "oublier") {
    session = null; Object.keys(blobs).forEach(function (k) { URL.revokeObjectURL(blobs[k]); }); blobs = {};
    caches.delete(CACHE).then(function () { repondre({ oublie: true }); }, erreur);
  }
};
