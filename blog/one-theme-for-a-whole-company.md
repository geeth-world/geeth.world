---
title: One theme for a whole company
date: 2026-12-29
description: Every GEETH app, from the geeth.world console to this website, wears Geeth Theme. We checked all 119 themes, in light and dark, so text stays readable in every one.
tags: design, accessibility, engineering
---

Each GEETH product started with its own look: the console, the account pages, the sign-in pages, the authenticator and this website. Five apps meant five sets of colours, and five places to fix the same mistake. Now they share one design system, **Geeth Theme**, with a theme picker at the top of every app.

## What a theme is

Geeth Theme has **119 themes**, each in light and dark, plus palettes, fonts and icons. A theme is more than colours. It sets the roundness of corners, the depth of shadows and the typeface, so a calm theme and a playful theme feel different, not just tinted.

Apps don't paint with fixed colours. They use the theme's tokens: the background of the page, of a panel and of a selected row; the colour of headings, text and links; good, warning and bad. Switch the theme and every app follows.

## Readable in every theme

A picker with 119 themes only helps if every one of them works. A colour that looks fine on one background can disappear on another. So we checked them all in Chrome: 119 themes, in two modes, against the colour setups of four apps, measuring the contrast of every kind of text on every background it sits on. The targets are 4.5:1 for text, and 3:1 for muted text, status colours and large marks.

The first run found problems. Some selected menu items were too faint. Some menus in the console were white on a dark tint and vanished in light themes. Bright yellow notices glared in dark mode. The fixes were small but systematic. For example, link-coloured text on soft backgrounds is now mixed with the theme's heading colour, which keeps its hue and makes it readable everywhere. After the fixes, every combination passes except one colour pair that belongs to a single theme itself.

Warning and error badges keep their fixed colours on purpose. Red should mean the same thing in every theme.

## One change, every app

Because the theme lives in one library, an improvement there reaches every app at its next build. Theme changes are only ever added: a published colour is never changed or removed, so apps outside geeth.world that use the theme don't break.

This website uses the same theme. Try the **Theme** button at the top of the page. Every page, including this post, follows it.
