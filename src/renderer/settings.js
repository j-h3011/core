(function () {
  var PROVIDERS = {
    copilot: { label: "GitHub Copilot", note: "Uses the account signed in with GitHub Copilot CLI. No API key needed.", key: false },
    claude: { label: "Claude", note: "Needs an Anthropic API key.", key: true },
    gemini: { label: "Gemini", note: "Needs a Google AI API key.", key: true }
  };

  window.SETTINGS_HTML =
    '<section class="grp"><h2>AI provider</h2>' +
    '<div class="choices" id="prov"></div>' +
    '<p class="note" id="prov-note"></p>' +
    '<label class="lbl" for="model">Model</label>' +
    '<input class="inp" id="model" type="text" placeholder="Leave blank to use the default" autocomplete="off">' +
    '<div id="key-row"><label class="lbl" for="key">API key</label>' +
    '<input class="inp" id="key" type="password" autocomplete="off">' +
    '<p class="note" id="key-state"></p></div></section>' +

    '<section class="grp"><h2>Platform</h2>' +
    '<p class="note">Test logins are netrc files. Choose the folder that holds them, then pick one for each environment.</p>' +
    '<div class="row"><input class="inp" id="netrc-path" type="text" readonly placeholder="No folder chosen">' +
    '<button class="btn ghost" id="pick-netrc" type="button">Choose folder</button></div>' +
    '<p class="msg" id="netrc-msg"></p><ul class="files" id="netrc-list"></ul>' +
    '<div id="envs"></div>' +
    '<button class="btn ghost" id="add-env" type="button">Add environment</button></section>' +

    '<section class="grp"><h2>Browser</h2>' +
    '<p class="note" id="browser-provider-note"></p>' +
    '<div class="choices"><label class="opt"><input type="radio" name="bmode" value="bundled"> Isolated Chromium / built-in runner (recommended)</label>' +
    '<label class="opt"><input type="radio" name="bmode" value="chrome"> My installed Chrome (not supported for AI runs yet)</label></div>' +
    '<label class="opt"><input type="checkbox" id="headless"> Run without showing the browser window</label></section>' +

    '<section class="grp"><h2>Automation</h2>' +
    '<div class="row"><input class="inp" id="automation-path" type="text" readonly placeholder="No folder chosen">' +
    '<button class="btn ghost" id="pick-automation" type="button">Choose folder</button></div>' +
    '<p class="note">Generated Playwright Test files are saved here and are not run automatically. The target project needs @playwright/test installed to run them.</p></section>' +

    '<section class="grp"><h2>Evidence</h2>' +
    '<div class="row"><input class="inp" id="ev-path" type="text" readonly placeholder="No folder chosen">' +
    '<button class="btn ghost" id="pick-ev" type="button">Choose folder</button></div>' +
    '<div class="choices"><label class="opt"><input type="checkbox" id="ev-shots"> Capture a final-page screenshot</label></div>' +
    '<p class="note">Every run creates a Markdown report. Video, HAR, and trace capture are not available yet.</p></section>' +

    '<div class="row"><button class="btn" id="save" type="button">Save settings</button></div>' +
    '<p class="msg" id="cfg-msg" role="status"></p>';

  window.initSettings = function (root) {
    var $ = function (s) { return root.querySelector(s); };
    if (!window.agent || !window.agent.loadConfig) {
      root.textContent = "Settings can only be changed in the desktop app.";
      return;
    }
    var cfg, hasKey = {}, files = [], pending = {}, file = "";

    function setMsg(el, text) { el.textContent = text || ""; }

    function refreshProvider() {
      var p = cfg.provider, def = PROVIDERS[p];
      setMsg($("#prov-note"), def.note);
      setMsg($("#browser-provider-note"), def.label+" test runs use "+(p==="copilot"
        ?"Playwright MCP in a fresh isolated Chromium browser."
        :"the built-in bounded browser runner.")+" Password fields and saved login files are not used. Run only against a non-production target you are authorized to test.");
      $("#model").value = cfg.models[p] || "";
      $("#key-row").hidden = !def.key;
      $("#key").value = pending[p] || "";
      setMsg($("#key-state"), hasKey[p] ? "A key is saved. Type a new one to replace it." : "No key saved yet.");
    }

    function buildProviders() {
      var box = $("#prov");
      Object.keys(PROVIDERS).forEach(function (id) {
        var lb = document.createElement("label"), rb = document.createElement("input");
        lb.className = "opt";
        rb.type = "radio"; rb.name = "prov"; rb.value = id; rb.checked = cfg.provider === id;
        rb.addEventListener("change", function () { cfg.provider = id; refreshProvider(); });
        lb.appendChild(rb);
        lb.appendChild(document.createTextNode(" " + PROVIDERS[id].label));
        box.appendChild(lb);
      });
    }

    function renderFiles() {
      var ul = $("#netrc-list");
      ul.textContent = "";
      files.forEach(function (f) {
        var li = document.createElement("li");
        li.textContent = f.file + ": " + f.machine + (f.login ? " (" + f.login + ")" : "");
        ul.appendChild(li);
      });
      renderEnvs();
    }

    function refreshNetrc() {
      $("#netrc-path").value = cfg.platform.netrcFolder || "";
      if (!cfg.platform.netrcFolder) { files = []; renderFiles(); return; }
      window.agent.listNetrc(cfg.platform.netrcFolder).then(function (res) {
        files = res.files || [];
        setMsg($("#netrc-msg"), res.error || (files.length ? "" : "No netrc files found in that folder."));
        renderFiles();
      });
    }

    function field(label, el) {
      var w = document.createElement("div"), l = document.createElement("label");
      w.className = "fld"; l.className = "lbl"; l.textContent = label;
      w.appendChild(l); w.appendChild(el);
      return w;
    }

    function input(value, placeholder, onInput) {
      var i = document.createElement("input");
      i.className = "inp"; i.type = "text"; i.value = value || ""; i.placeholder = placeholder;
      i.addEventListener("input", function () { onInput(i.value); });
      return i;
    }

    function renderEnvs() {
      var box = $("#envs");
      box.textContent = "";
      cfg.platform.environments.forEach(function (env, idx) {
        var row = document.createElement("div"), sel = document.createElement("select"), rm = document.createElement("button");
        row.className = "env";
        row.appendChild(field("Name", input(env.name, "e.g. Staging", function (v) { env.name = v; })));
        row.appendChild(field("Site address", input(env.baseUrl, "https://staging.example.com", function (v) { env.baseUrl = v; })));
        row.appendChild(field("API address", input(env.apiUrl, "https://api.staging.example.com", function (v) { env.apiUrl = v; })));
        sel.className = "inp";
        var none = document.createElement("option");
        none.value = ""; none.textContent = "None";
        sel.appendChild(none);
        var names = files.map(function (f) { return f.file; });
        if (env.netrc && names.indexOf(env.netrc) < 0) names.push(env.netrc);
        names.forEach(function (n) {
          var o = document.createElement("option");
          o.value = n;
          o.textContent = files.some(function (f) { return f.file === n; }) ? n : n + " (not found)";
          sel.appendChild(o);
        });
        sel.value = env.netrc || "";
        sel.addEventListener("change", function () { env.netrc = sel.value; });
        row.appendChild(field("Login file", sel));
        rm.type = "button"; rm.className = "btn ghost"; rm.textContent = "Remove";
        rm.addEventListener("click", function () { cfg.platform.environments.splice(idx, 1); renderEnvs(); });
        row.appendChild(rm);
        box.appendChild(row);
      });
    }

    function bindChecks() {
      var map = { "#headless": ["browser", "headless"], "#ev-shots": ["evidence", "screenshots"] };
      Object.keys(map).forEach(function (sel) {
        var el = $(sel), path = map[sel];
        el.checked = !!cfg[path[0]][path[1]];
        el.addEventListener("change", function () { cfg[path[0]][path[1]] = el.checked; });
      });
      root.querySelectorAll('input[name="bmode"]').forEach(function (r) {
        r.checked = r.value === cfg.browser.mode;
        r.addEventListener("change", function () { if (r.checked) cfg.browser.mode = r.value; });
      });
      $("#ev-path").value = cfg.evidence.folder || "";
      $("#automation-path").value = cfg.automation.directory || "";
    }

    window.agent.loadConfig().then(function (res) {
      cfg = res.config; hasKey = res.hasKey || {}; file = res.file || "";
      buildProviders(); refreshProvider(); bindChecks(); refreshNetrc();

      $("#model").addEventListener("input", function () { cfg.models[cfg.provider] = $("#model").value; });
      $("#key").addEventListener("input", function () { pending[cfg.provider] = $("#key").value; });
      $("#pick-netrc").addEventListener("click", function () {
        window.agent.chooseFolder().then(function (p) { if (p) { cfg.platform.netrcFolder = p; refreshNetrc(); } });
      });
      $("#pick-ev").addEventListener("click", function () {
        window.agent.chooseFolder().then(function (p) { if (p) { cfg.evidence.folder = p; $("#ev-path").value = p; } });
      });
      $("#pick-automation").addEventListener("click", function () {
        window.agent.chooseFolder().then(function (p) { if (p) { cfg.automation.directory = p; $("#automation-path").value = p; } });
      });
      $("#add-env").addEventListener("click", function () {
        cfg.platform.environments.push({ name: "", baseUrl: "", apiUrl: "", netrc: "" });
        renderEnvs();
      });
      $("#save").addEventListener("click", function () {
        var msg = $("#cfg-msg"), bad = cfg.platform.environments.filter(function (e) {
          return (e.baseUrl && !/^https?:\/\//.test(e.baseUrl)) || (e.apiUrl && !/^https?:\/\//.test(e.apiUrl));
        });
        if (bad.length) { setMsg(msg, "Addresses need to start with http:// or https://. Check the environments above."); return; }
        window.agent.saveConfig({ config: cfg, keys: pending }).then(function (r) {
          if (r.ok) {
            pending = {}; hasKey = r.hasKey || {}; refreshProvider();
            if (window.updateSelectedAIProvider) window.updateSelectedAIProvider(cfg.provider);
            setMsg(msg, file ? "Settings saved to " + file : "Settings saved.");
          }
          else { setMsg(msg, r.error || "Couldn't save the settings."); }
        }).catch(function () {
          setMsg(msg, "Couldn't save. Close the app completely and run npm start again so all four updated files load.");
        });
      });
    }).catch(function () {
      root.textContent = "Couldn't load settings. Check that all four updated files are in place, then close the app completely and run npm start again.";
    });
  };
})();
