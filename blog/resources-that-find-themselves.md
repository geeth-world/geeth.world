---
title: Resources that find themselves
date: 2026-12-29
description: Instead of typing every URL into an access-control console, geeth.world apps report the routes they serve and the permissions they check, so nothing is left unprotected.
tags: RBAC, permissions, developers
---

Role-based access control has an awkward first step: before you can say who may open `/reports/export`, someone has to tell the access-control system that `/reports/export` exists. In most systems that someone is a person typing URLs into a console. The list falls behind the code from the first release.

geeth.world turns that around. **Your app tells the console what it has.**

## The auto-scan

While your app runs, the SDKs report two things:

- **The URLs it serves.** Every route your frontend, backend and socket server see, as a shape such as `/orders/%`, never with the real ids.
- **The permissions its code checks.** Each `can('orders.read')` in your backend or browser code.

These appear in the console under **Resources & Permissions**, grouped by the part of your app that reported them, such as "GT Studio (local), Frontend" or "GT Backend (Local), Backend". Nested paths form a tree, so `/transactions/receipts` sits under `/transactions`.

## Recognized and available

The console splits the list in two:

- **Available** is everything the scan found.
- **Recognized** is what you have chosen to manage.

You don't have to adopt every URL a scan turns up. Pick the ones that matter, and give each the standard permissions (read, write, update, delete and owner) plus any of your own.

## From resources to people

Resources become useful when they reach people. Map them into **licences** and **roles**, then give those to people or groups. Every new app starts with a **Full Access** licence and an **Admin** role, so the first person is never locked out. When someone's access changes, every running copy of your app knows within moments.

## Why it matters

The point is not saving a few minutes of typing. A list the code writes cannot fall behind the code. When a developer adds a route, it shows up under Available the next time anyone visits it. If nobody has decided who may open it, you can see that at a glance.

Read [Resources, permissions and the auto-scan](/guides/resources) for the details, and the [Roles and permissions SDK](/guides/rbac-sdk) guide for `can()` in your code. The [Roles and licences product page](/products/access-control) puts it all together.
