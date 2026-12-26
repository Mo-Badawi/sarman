// Builds dist/turkish-academy.html: one file with all CSS and JS inlined.
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(resolve(root, "dist"), { recursive: true });
const tmpCss = resolve(root, "dist/.app.css");
execSync(`npx tailwindcss -c tailwind.config.ts -i src/app/globals.css -o ${tmpCss} --minify`, { cwd: root, stdio: "inherit" });
const css = readFileSync(tmpCss, "utf8").replaceAll('"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"').replaceAll('"Fraunces Variable"', '"Fraunces"');

const out = await esbuild.build({
  entryPoints: [resolve(root, "spa/main.tsx")],
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  target: "es2020",
  jsx: "automatic",
  // Optional overrides of src/lib/cloud-config.ts (only when set, e.g. tests against the Firebase emulators).
  define: {
    "process.env.NODE_ENV": '"production"',
    // Sarman's voice clips sit next to the HTML file (relative URL).
    "process.env.NEXT_PUBLIC_SPA": '"1"',
    ...Object.fromEntries(
      ["NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_EMULATOR"].map((k) => [`process.env.${k}`, k in process.env ? JSON.stringify(process.env[k]) : "undefined"]),
    ),
  },
  alias: { "next/link": resolve(root, "spa/next-link.tsx"), "next/navigation": resolve(root, "spa/next-navigation.ts"), "@": resolve(root, "src") },
  logLevel: "warning",
  logOverride: { "unsupported-directive": "silent" },
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const boot = `(function(){try{var s=JSON.parse(localStorage.getItem('turkish-academy-v1')||'{}').state||{};var p=s.prefs||{};var l=p.locale||'en';var t=p.theme||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);var e=document.documentElement;e.lang=l;e.dir=l==='ar'?'rtl':'ltr';e.dataset.theme=d?'dark':'light';}catch(_){}})();`;

const icon = Buffer.from(readFileSync(resolve(root, "src/app/icon.png"))).toString("base64");

// Home-screen app icons + manifest, served next to the HTML file.
const manifest = {"name": "Sarman — Learn Turkish", "short_name": "Sarman", "description": "Learn Turkish from A0 to C2 with an Arabic, English or Turkish interface.", "display": "standalone", "orientation": "portrait", "background_color": "#fbf7f0", "theme_color": "#0a7f87", "lang": "en", "categories": ["education"], "start_url": "./", "scope": "./", "id": "./", "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"}, {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"}, {"src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]};

const html = `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<link rel="icon" type="image/png" href="data:image/png;base64,${icon}">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="application-name" content="Sarman">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Sarman">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sarman — Learn Turkish</title>
<meta name="description" content="Learn Turkish from A0 to C2 with an Arabic, English or Turkish interface.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://mo-badawi.github.io/sarman/">
<meta property="og:title" content="Sarman: Learn Turkish">
<meta property="og:description" content="Learn Turkish from A0 to C2 with an Arabic, English or Turkish interface.">
<meta property="og:image" content="https://mo-badawi.github.io/sarman/icons/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#fbf7f0" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#010409" media="(prefers-color-scheme: dark)">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Baloo+Bhaijaan+2:wght@400..800&family=Nunito:wght@400..1000&display=swap" rel="stylesheet">
<script>${boot}</script>
<style>${css}</style>
</head>
<body class="min-h-dvh">
<div id="root"></div>
<script>${js}</script>
</body>
</html>
`;
writeFileSync(resolve(root, "dist/turkish-academy.html"), html);
writeFileSync(resolve(root, "dist/manifest.webmanifest"), JSON.stringify(manifest, null, 2));
cpSync(resolve(root, "public/icons"), resolve(root, "dist/icons"), { recursive: true });
cpSync(resolve(root, "public/sarman-voice"), resolve(root, "dist/sarman-voice"), { recursive: true });
console.log(`dist/turkish-academy.html  ${(html.length / 1024).toFixed(0)} KB`);
