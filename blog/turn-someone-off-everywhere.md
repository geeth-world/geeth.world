---
title: Turn someone off once, everywhere
date: 2026-12-29
description: When an admin signs someone out or turns them off, every app they use should know at once. How geeth.world reaches running apps, and what the SDK does with a 401.
tags: single sign-on, security, developers
---

Single sign-on makes signing in easy. The harder half is signing out. When someone leaves the company, or an account looks compromised, an admin needs every session of that person to end now, in every app. "When their token expires" is not good enough.

## One action in the console

In the admin console, an admin can sign a person out of all their sessions, turn their account off, or take away a role or licence. With geeth.world, that one action is all it takes.

## How it reaches running apps

Three paths carry the change to your apps:

- **The live connection.** Each running copy of an app keeps a connection to geeth.world. Commands travel over it at once, so a person can be signed out of all their sessions within a second.
- **Back-channel logout.** Apps registered for it are told server to server when a session ends. The SDKs handle that call for you.
- **Every request.** The SDK checks the session on the requests your backend handles, so a session that ended elsewhere is not honoured again.

Signing out works the same way in the other direction: signing out of any app ends the project session and signs the person out of every app they used.

## What the person sees

When a session has ended, the next API call from the front end gets an honest answer:

- `401 {"error":"unauthenticated","login":"/auth/login"}` means "we don't know who you are". The browser SDK shows the sign-in page again.
- `403` means "we know who you are, but you may not do this": no licence for the app, or a missing permission.

The two are easy to mix up, and the difference matters. A 401 should send the person to sign in. A 403 should never do that, because signing in again changes nothing.

## Live connections too

WebSocket and Socket.IO servers using `@geeth/sso-socket-ts` check each connection with a one-time ticket. They also close sockets whose session has ended, so a chat window or a live editor does not keep running for someone who has been turned off.

## No back door

When geeth.world cannot be reached, the SDK does not guess. After two failed calls in a row, or no answer within five seconds, it refuses the requests that need a check. A sign-out that cannot be checked is not quietly skipped.

The [Sign-in SDK](/guides/sso-sdk) guide covers the routes and answers. [Single sign-on](/guides/single-sign-on#one-sign-out) explains one sign-out across apps, and [Running apps](/guides/live-runtime) explains the live connection.
