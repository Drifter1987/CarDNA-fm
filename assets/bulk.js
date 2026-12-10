/* F-17 — bulk VIN upload.
   Real as of Turn 59: the CSV is parsed and checked in the browser, then every valid VIN is decoded
   through the same path the decoder uses and saved to this account's garage — one at a time, in order,
   stopping when the plan's saved-vehicle limit is reached. Nothing is written for a row that fails the
   VIN rule, and every row it cannot take is named with its reason instead of being dropped. */
(function () {
  "use strict";

  var VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
  var MAX_BYTES = 2 * 1024 * 1024;

  function readText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("That file could not be read.")); };
      reader.readAsText(file);
    });
  }

  function rowsOf(text) {
    return text.split(/\r?\n/).map(function (line) {
      return String(line).split(/[,;\t\s]+/)[0].replace(/"/g, "").trim().toUpperCase();
    }).filter(function (value) {
      return value && value !== "VIN";
    });
  }

  /* A pasted list is read the same way a file is: one VIN per line, or several to a line separated by
     spaces, commas or tabs. Nothing about the VIN rule loosens. */
  function rowsOfPasted(text) {
    return String(text).split(/[\s,;]+/).map(function (value) {
      return value.replace(/"/g, "").trim().toUpperCase();
    }).filter(function (value) {
      return value && value !== "VIN";
    });
  }

  /* How many more vehicles this plan keeps: -1 when it has no cap. Asked before each save, because the
     garage's own count grows as the run goes on. */
  function room() {
    var a = window.CarDNAAuth;
    var lim = a && a.limitsNow ? a.limitsNow() : null;
    if (!lim || !lim.vehicles) { return -1; }
    var saved = window.CarDNAGarage ? window.CarDNAGarage.list().length : 0;
    return Math.max(lim.vehicles - saved, 0);
  }

  function fullMessage() {
    var a = window.CarDNAAuth;
    var lim = a && a.limitsNow ? a.limitsNow() : null;
    var plan = a && a.effectivePlan && a.planLabel
      ? a.planLabel(a.effectivePlan())
      : "current";
    var cap = lim && lim.vehicles ? lim.vehicles : 0;
    return "The " + plan + " plan keeps " + cap +
      (cap === 1 ? " saved vehicle" : " saved vehicles") + ".";
  }

  /* One VIN: decode it, then save it under the identity the decode filed. */
  function add(vin) {
    if (!window.CarDNAVin) {
      return Promise.resolve({ ok: false, error: "The decoder is not loaded on this page." });
    }

    return Promise.resolve(window.CarDNAVin.resolve(vin)).then(function (answer) {
      if (!answer || answer.ok === false) {
        return { ok: false, error: (answer && answer.error) || "It could not be decoded." };
      }
      if (!window.CarDNAGarage) {
        return { ok: false, error: "The garage is not loaded on this page." };
      }

      var f = answer.fields || {};
      var saved = window.CarDNAGarage.save({
        vin: vin,
        year: f["Model Year"] || "",
        make: f["Make"] || "",
        model: f["Model"] || ""
      });

      if (saved && saved.ok === false) {
        return { ok: false, error: saved.error || "The garage refused it." };
      }
      return { ok: true, label: answer.label || "", year: f["Model Year"] || "" };
    }).catch(function (error) {
      return { ok: false, error: error && error.message ? error.message : String(error) };
    });
  }

  window.CarDNABulk = {
    live: true,

    /* Contract: upload({ file }) → { ok, message, detail }.
       detail carries every list — saved, already, failed, rejected — so the panel can name each one
       rather than summarize what it did. */
    upload: function (args) {
      var file = args && args.file;
      var pasted = args && args.text ? String(args.text) : "";
      var useText = pasted.trim().length > 0;

      if (!file && !useText) {
        return { ok: false, error: "Choose a CSV file, or paste the VINs in the box." };
      }
      if (file && !useText && file.size > MAX_BYTES) {
        return { ok: false, error: "Keep the file under 2 MB — that is around 60,000 VINs." };
      }

      var read = useText ? Promise.resolve(pasted) : readText(file);

      return read.then(function (text) {
        var rows = useText ? rowsOfPasted(text) : rowsOf(text);
        if (!rows.length) {
          return { ok: false, error: "That file has no rows. One VIN per line is enough." };
        }

        var accepted = [];
        var rejected = [];
        rows.forEach(function (vin) {
          if (VIN.test(vin)) { accepted.push(vin); }
          else { rejected.push({ vin: vin, reason: "Not 17 characters without I, O or Q." }); }
        });
        if (!accepted.length) {
          return { ok: false, error: "No row is a valid VIN: " + rows.length + " checked, none usable." };
        }

        var savedVins = [];
        var already = [];
        var failed = [];
        var noYear = [];
        var stop = "";

        return accepted.reduce(function (chain, vin) {
          return chain.then(function () {
            if (stop) { failed.push({ vin: vin, reason: stop }); return; }
            if (window.CarDNAGarage && window.CarDNAGarage.has(vin)) { already.push(vin); return; }
            if (room() === 0) {
              stop = fullMessage() + " Remove one, or move up a plan.";
              failed.push({ vin: vin, reason: stop });
              return;
            }

            return add(vin).then(function (result) {
              if (!result.ok) {
                failed.push({ vin: vin, reason: result.error });
                /* A refusal that empties the plan stops the run; a decode failure does not, because the
                   next VIN can still be good. */
                if (room() === 0) { stop = result.error; }
                return;
              }
              savedVins.push(vin);
              if (!result.year) { noYear.push(vin); }
            });
          });
        }, Promise.resolve()).then(function () {
          var parts = [
            savedVins.length + " saved",
            already.length + " already in your garage",
            failed.length + " not saved",
            rejected.length + " rejected"
          ];

          /* A VIN whose model-year position holds no year code is saved with no year. The decoder
             knows that, so the run says it, rather than leaving a bare make in the list (Turn 64). */
          var yearNote = noYear.length
            ? " " + noYear.length + " saved with no model year (" + noYear.join(", ") + ") — the VIN's year position has no year code."
            : "";

          return {
            ok: true,
            message: accepted.length + " valid VIN" + (accepted.length === 1 ? "" : "s") + " of " +
              rows.length + " row" + (rows.length === 1 ? "" : "s") + " — " + parts.join(" · ") + "." +
              yearNote +
              (failed.length ? " " + failed[0].reason : ""),
            detail: { saved: savedVins, already: already, failed: failed, rejected: rejected, noYear: noYear }
          };
        });
      }).catch(function (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
      });
    }
  };
})();
