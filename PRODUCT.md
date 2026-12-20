# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

No single group leads. The homepage serves three kinds of visitor about equally:

- people who might hire Mat (recruiters and engineers who skim, then look for proof)
- peers and friends (Hack Club people, other makers, people arriving from a project or post)
- security contacts (orgs and researchers looking at Mat's security work)

The page has to work for a quick skim and for a longer browse.

## Product Purpose

matmanna.dev is Mat Manna's personal site: a homepage, a projects collection and a blog. Success on the homepage means a visitor opens a project or reads a blog post. Contact and the resume stay reachable but are not the main goal.

## Positioning

A personal site written in Mat's own voice, with live signals a template can't have: a map of where Mat is right now and a heatmap of recent coding activity.

## Operating Context

- Visitors arrive from GitHub, Hack Club, project links, blog posts and resumes.
- Desktop and mobile, light and dark themes.

## Capabilities and Constraints

- Jekyll with the `jekyll-theme-doctored` gem, Tailwind, markdown; deployed on Cloudflare Pages.
- Homepage content lives in `_includes/home.md`; projects in `_projects/`; posts in `_posts/`.
- Live images: `location.matmanna.dev` (map) and `heatmap.matmanna.dev` (activity), each with light and dark variants.
- Page weight should stay small. Prefer the lightweight option when it is obviously available; heavier ideas are allowed and can be optimized later.
- The map and heatmap may move, shrink, sit to the side or appear on hover.

## Brand Commitments

- Keep: sidenote footnotes beside the text on wide screens, the 88x31 button row, the live map and heatmap (placement is free).
- Keep the playful voice: "Ahoy!", the `:word` headings, the mystery button, the asides.
- Colors are mostly fixed (stone neutrals, dark and light); small liberties are fine.
- Hack Club is always written "Hack Club".
- Must not read as a template developer portfolio or as a corporate resume.
- Effects stay hidden until the visitor triggers them.

## Evidence on Hand

- Org logos in `assets/images/orgs/` (bloomerang, canvas, gitlab, hackclub, psu, scratch).
- Project card images in `assets/images/projects/cards/`.
- Social badges in `assets/images/badges/social/`.
- Four blog posts in `_posts/`, about 28 project pages in `_projects/`.
- Reference sites Mat named: varun.ch, kognise.dev, alexplescan.com, matthewhamilton.dev, news.ycombinator.com.

## Product Principles

- Projects and writing are the destination; everything else leads to them.
- Personal voice over polish.
- Small by default.
- Nothing moves until asked.
