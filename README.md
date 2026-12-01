<div align="center">

# ⚖️ GitInfo 🚀

**Inspect any GitHub, GitLab, Codeberg, or Gitea repository size, health metrics, and language breakdowns before you clone!**

[![Live Demo](https://img.shields.io/badge/Live_Demo-gitinfo.pages.dev-2563EB?style=for-the-badge&logo=cloudflarepages&logoColor=white)](https://gitinfo.pages.dev)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg?style=for-the-badge)](LICENSE)
[![GitHub Stars](https://img.shields.io/github/stars/M5Devs/GitInfo?style=for-the-badge&logo=github&color=gold)](https://github.com/M5Devs/GitInfo/stargazers)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

[**🌐 Explore Live App**](https://gitinfo.pages.dev) • [**Report Bug**](https://github.com/M5Devs/GitInfo/issues) • [**Request Feature**](https://github.com/M5Devs/GitInfo/issues)

</div>

---

GitInfo is a modern, lightweight, and responsive web application designed to inspect and display detailed metrics for public GitHub, GitLab, Codeberg, and Gitea repositories, with a primary focus on calculating and formatting repository size.

## ✨ Features

- **Multi-Platform Inspection:** Paste a GitHub, GitLab, Codeberg, or Gitea URL (or use a prefix like `gl:owner/repo`) and get size, stars, forks, issues, license, and language metrics from the right API.
- **Dynamic Size Calculation:** Displays repository weight dynamically in KB, MB, or GB with high precision and an interactive gauge bar.
- **Instant Search & Regex Parsing:** Parses platform URLs (`https://github.com/owner/repo`, `https://gitlab.com/group/project`, `https://codeberg.org/owner/repo`, `https://gitea.com/owner/repo`) plus shorthand prefixes (`gh:`, `gl:`, `cb:`, `gt:`) and plain `owner/repo` formats with instant validation.
- **Language Breakdown:** Color-coded proportional visualization of repository languages and percentages.
- **Token Vault:** Optional GitHub PAT, GitLab token, Codeberg token, and Gitea token storage in `localStorage` for private repositories and higher rate limits.
- **Hero Repository Dashboard:** Displays key stats (Stars ⭐, Forks 🍴, Open Issues ⚠️, Watchers 👀), license type, default branch, description, homepage, and relative time of last push.
- **Dark-Mode-First Aesthetic:** Clean, modern developer-focused UI inspired by Vercel and GitHub styling.
- **Cloudflare Pages Ready:** Builds clean static output to `dist/`.

## 🖥️ Desktop — GitInfo Native Edition

GitInfo is moving to 100% native desktop applications. No Tauri, no Rust runtime, no embedded browser, and no bundled Chromium — just compiled machine code against each operating system's native APIs.

> 🥩 **Raw Native Performance:** 0% Webview bloat • 100% Compiled Machine Code • < 2MB Binary • Instant 0ms Launch

| Platform | Native stack | Status |
| --- | --- | --- |
| 🪟 Windows | Raw C++20 / Win32 — native standalone executable | Native pre-release |
| 🐧 Linux | Raw C++ / Native GTK — zero runtime dependencies | Native pre-release |
| 🍏 macOS | Pure Swift / SwiftUI — native Apple design & animations | Native pre-release |

Native binaries are published on the [GitHub Releases page](https://github.com/M5Devs/GitInfo/releases) as pre-releases while the C++ and Swift ports are finalized.

## 🛠️ Tech Stack

- **Framework & Build:** Vite + Vanilla TypeScript
- **Styling:** Tailwind CSS
- **Testing:** Vitest
- **Desktop (upcoming):** Pure C++20 (Win32 / GTK) and Swift / SwiftUI native binaries
- **Deployment Target:** Cloudflare Pages (`dist/`)

## 🔐 OAuth Configuration

One-click OAuth is optional. Add these environment variables in Cloudflare Pages (or a local `.env` file) to enable it:

- `VITE_GITHUB_CLIENT_ID` — public GitHub OAuth app client ID.
- `VITE_GITLAB_CLIENT_ID` — public GitLab OAuth app client ID.
- `VITE_CODEBERG_CLIENT_ID` — public Codeberg OAuth app client ID.
- `GITLAB_CLIENT_ID` / `GITLAB_CLIENT_SECRET` — server-side GitLab OAuth app credentials.
- `CODEBERG_CLIENT_ID` / `CODEBERG_CLIENT_SECRET` — server-side Codeberg OAuth app credentials.

Users can always connect private repositories with a personal access token from the Token Vault instead.

## 📜 License

This project is licensed under the Apache 2.0 License. See `LICENSE` for details.
