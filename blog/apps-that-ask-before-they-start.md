---
title: Apps that ask before they start
date: 2026-12-29
description: Why every geeth.world app server needs a start key from the console, and how kill and auto-shutdown make a copied app useless.
tags: app protection, start keys, security
---

Most sign-in systems protect the people who use an app. They do much less for the app itself. If a developer leaves with a copy of your backend and its settings on their laptop, that copy can usually start, talk to the sign-in service and pretend to be you. geeth.world closes that gap with a simple rule: **an app server does not start until the console says it may.**

## A key for every start

In the console, under **Register › Secrets**, you make a **start key** for a part of your app: the frontend, the backend or the socket server. A key can be one-time, or reusable for a set number of copies, and it always has an end date. When the app starts, the SDK trades the key for a credential. Without a valid key, it stops with a clear message instead of running.

You also choose how the credential behaves once the app runs: fixed for the life of that copy, or rotated on an interval, from every 30 minutes to every month. The running copy swaps its credential by itself, so nobody has to restart anything.

## Every copy, live

Each copy that starts shows up under **Live**. You can see where it runs, which SDK version it uses, the log lines it writes, the routes it serves and the permission checks it makes, as they happen. Visits are sent as route shapes such as `/orders/%`, never with the real ids, and permission checks carry a user id, never an email address. Read more in [Running apps: Live, kill and auto-shutdown](/guides/live-runtime).

## Kill, and auto-shutdown

Two things end a copy:

- **Kill.** Stop one copy, or all of them, from the console. The command reaches the app at once and the process exits.
- **Auto-shutdown.** A copy whose credential ends shuts itself down, even if nobody remembers it is running.

Put those together and a copy someone took with them is not worth much. It cannot start without a new key, and the one that is already running ends on schedule.

## Failing closed

What happens when geeth.world cannot be reached? The SDK treats the service as down after two failed calls in a row, or a call that gets no answer within five seconds. It then shows people that sign-in is unavailable and refuses the requests that need it. It does not let them through unchecked. An app that cannot ask is an app that does not open.

## Updates that happen

The SDK also reports its version when the app starts. When a security fix comes out, the console and an email tell you which apps need it and by when. After that date, outdated apps are stopped. [Security updates to the SDKs](/guides/sdk-updates) has the details.

Start keys, the live view and kill together make [app protection](/products/app-protection) part of the sign-in system, not something added later. The step-by-step guide is [Starting your app with a start key](/guides/starting-apps).
