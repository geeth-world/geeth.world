---
title: Shared links you can take back
date: 2026-12-29
description: How geeth.world share links work: public, email or one-time-code links, snapshot or live content, permissions on every link, and revoking at any time.
tags: shared links, security, product
---

"Anyone with the link" is the most convenient way to share something, and the hardest to undo. Once a link is forwarded, it travels wherever the next person sends it. We built **Shared** so the apps on geeth.world can offer that convenience without losing control of it.

## Three ways a link opens

When someone in your app shares an item, such as a chat, a report or a document, the app picks how the link opens:

- **Public.** Anyone with the link, with no sign-in. For things that are fine to be seen by whoever gets the link.
- **Email.** Only people signed in with a verified email address on the list, up to 50 of them. Nobody else gets in.
- **Code.** The people on the list need no account. A visitor enters their email address, gets a six-digit code and opens the item.

An admin can turn each of the three on or off for the whole project in the security policy.

## Snapshot or live

By default, a link shares a **snapshot**: the content as it was when the link was made. Later changes to the original do not leak out through an old link. When an item should stay current, such as a dashboard, the app can share it **live** instead.

## Permissions on every link

Every shared item carries permissions, with the same names your app already uses for its roles, such as `chats.read` or `chats.write`. A person can only share permissions they hold themselves. Your app checks them on the shared page exactly as it checks a signed-in person: `req.share.can('chats.write')`.

## Taking it back

This is the part that matters most. A link stops working when:

- it expires;
- someone revokes it, in your app or in the console;
- the person who made it is suspended or deleted;
- its app is removed.

An admin can also narrow a link without revoking it: open **Shared** in the console, choose **Edit permissions**, and take away what it no longer needs. Your app needs no change. Every change is written to the audit log, and the reports have a **Shares** page with active and public links and views by country.

## For developers

The calls are `sso.share.create`, `update`, `list` and `revoke`, and the shared page is guarded with `sso.shared({ require: 'chats.write' })`. If you only want this part, install `@geeth/sso-secure-share-ts`. It works on your server and in Angular.

Read the full guide in [Shared links](/guides/share-links), or see the [Shared links product page](/products/shared-links).
