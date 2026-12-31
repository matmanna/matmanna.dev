---
layout: project
title: Dactyl
description: Open source terminal multiplexer for coding agents following Herdr's base, Rex's standards, and your flow.
image: /assets/images/projects/dactyl.webp
card_image: /assets/images/projects/cards/dactyl-card.webp
start_date: 2026-12-17
activity_status: active
links:
  - title: Docs
    url: https://dactyl.fly
    icon: fa-solid fa-up-right-from-square
  - title: Source
    url: https://github.com/matmanna/dactyl
    icon: fa-brands fa-github
  - title: dactyl.matmanna.dev
    url: https://dactyl.matmanna.dev/
    icon: fa-solid fa-up-right-from-square
tags:
  - Terminals
  - Agentic Tooling
  - Open Source
skills:
  - name: Agentic Tooling
    icon: fa-solid fa-code
preview:
  tint: "#17181B"
  icon: /assets/previews/dactyl-icon.svg
  video: /assets/previews/dactyl.mp4
  stills:
    - src: /assets/previews/dactyl-phone.webp
      shape: phone
---

Dactyl is an open source, extensible terminal multiplexer and desktop terminal for people who run several coding agents across a laptop and remote machines. Terminals keep running when the window closes and come back after restarts, every pane, tab and space shows which agent is working, blocked or done, and a phone companion attaches to the same sessions. It builds on Herdr's server and aims for Rex-level simplicity and polish.

Dactyl is a beta (0.1.0-beta.13) under the MIT license, with installs for Linux, macOS and Windows, apt and dnf packages, and a Nix flake. The docs at dactyl.fly cover install, what it needs and how to build it from source.

What it does:

- Every pane, tab and session shows whether its agent is working, blocked, failed or done, and a click on the notification opens the pane that needs you.
- Terminals keep running when the window closes. After a server restart, agents come back where they were.
- A sidebar lists sessions from every machine with their tabs, and a command palette reaches every command, session and setting from one field.
- Git worktrees get a session each, made and removed from one list, and a ports view shows what a session listens on, to open, copy or forward.
- A browser pane opens a page beside the terminal (`dactyl browser localhost:3000`), with tabs and its own logins or yours.
- It works with Herdr and Rex: the Dactyl window, the Herdr app and a Rex client can share one server, and Herdr's layouts, themes and mods carry over. Custom blocks drawn by Lua scripts and a Rex-compatible CLI are experimental.

On one computer with the same workload, the README measures opening 50 terminals at 0.22 s (Herdr 0.21 s, Rex 1.34 s), 23 MB of memory with 50 terminals (Herdr 16 MB, Rex 83 MB), a server restart in 56 ms (Herdr 70 ms, Rex 237 ms), and programs surviving that restart, which they do not in Rex.
