# Which portrait should Goddess Collection explore next?

[中文研究与规划](roadmap.zh.md) · [All 18 subjects and source links](../reports/character-interest.md) · [Try Mercury Yuzu](https://uncensorcloud.com/mercury-yuzu/?lang=en&utm_source=github&utm_medium=research&utm_campaign=softmotion_21#pose=run)

**Goddess Collection currently features Mercury Yuzu.** Our first proposed test pairs a Cleopatra-inspired portrait at sunset with a Daji-inspired portrait in moonlight and an original silver-haired duelist. These are concepts for feedback. No new character or release date is confirmed. Game characters discussed below are external audience references only. No affiliation or licensing arrangement is implied.

## Who drew the most attention in December 2026?

The answer depends on the audience and the question. For the lab, we care about which kind of movement a viewer might want to frame and photograph.

| Signal | Leader in the stated sample | What the signal measures |
| --- | --- | --- |
| 2026 video game character searches on one adult platform | Lara Croft, followed by Tifa Lockhart, Ada Wong, Chun-Li and Lucia Caminos | The [24 heures report](https://www.24heures.ca/2026/12/09/voici-les-personnages-de-jeux-video-les-plus-populaires-sur-pornhub-en-2026) and [GamerSky coverage](https://www.gamersky.com/news/202612/2266489.shtml) cover the same Pornhub ranking. This is one audience. |
| English Wikipedia, 28 Nov–27 Dec | Lucia Caminos, 211,491 views among 11 game characters | [Daily views](https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia.org/all-access/user/Lucia_Caminos/daily/20261128/20261227). Lara Croft had 21,598. |
| Chinese Wikipedia, 28 Nov–27 Dec | Tifa Lockhart, 3,434 views among 10 complete articles | [Edition comparison](../reports/character-interest.md). The Lucia article lacks a full month. |
| Japanese Wikipedia, 28 Nov–27 Dec | Chun-Li, 3,651 views among 7 complete articles | [Edition comparison](../reports/character-interest.md). Ada Wong was second at 3,144. |
| Chinese and Japanese Wikipedia, 21–27 Dec | Chun-Li, 568 views in Chinese and 659 in Japanese | [Final week](../reports/character-interest.md). The samples have 11 and 8 complete articles, respectively. |
| International recognition in a 2024 player poll | Lara Croft | [BAFTA](https://www.bafta.org/media-centre/press-releases/lara-croft-crowned-most-iconic-video-games-character-of-all-time-according-to-bafta-poll/) reported over 4,000 participants. This is a historical recognition poll. |

Public attention, long-term recognition and demand for a 3D portrait tool are different signals. For instance, an adventure heroine suggests a strong test of a landing seen from below. A poised evening portrait might be better served by precise hand posing, eye contact and control over lighting. A martial arts sequence puts the support foot, clothing and camera timing under stress. These are movement ideas we can test with [Mercury Yuzu today](goddess-collection.md).

## What helps us choose an original character?

[Pixiv’s BOOTH report](https://www.pixiv.co.jp/2026/02/06/110000) puts 2025 transaction value in its 3D model category at about ¥10.4 billion, up from ¥5.8 billion in 2024. That category covers many kinds of downloadable assets. We take it as a reason to test repeat interest in styling and accessories. It cannot establish demand for this studio.

| Concept under consideration | A shot worth trying | What it would test |
| --- | --- | --- |
| **Cleopatra**, a new interpretation of the historical queen | Sunset on the Nile. A seated queen lifts a hand to steady her crown as she turns toward the light. | Hand contact, layered linen, metal reflections. The English and Japanese articles led the seven classic subjects with 583,909 and 11,138 monthly views. Historical interest may account for many of them. |
| **Daji**, a new interpretation of the fox-spirit legend | A sleeve passes through moonlight as a fan of tails settles behind her. | Silhouette control and mobile performance with multiple moving parts. The Chinese article led the seven classics with 6,658 monthly views. |
| **Nyra**, a working name for an original silver-haired duelist | A blade stops, her hair keeps moving, and the photographer catches the instant before it settles. | Delayed motion, hair and garment interaction. This concept has no established audience in the comparison. |

Each concept would need a distinct face, outfit, artwork and movement vocabulary. The creative direction draws on history, literature and original design. Modern game models, character likenesses and costume designs are outside this plan.

## Proposed order of work

**First, make one shoot worth repeating.** Use Mercury Yuzu as the reference. Test a direct link to [Run](https://uncensorcloud.com/mercury-yuzu/?lang=en&utm_source=github&utm_medium=research&utm_campaign=softmotion_21#pose=run), a one-shot camera exercise and a saved look. Watch for successful starts on mobile, completed portraits and a second shoot. Keep wardrobe editing terms visible before users try a paid control.

**Then compare themes fairly.** Prepare three equally polished views for each concept. Match framing, image size and number of options, and randomize their order. Ask which portrait a visitor would make first and which tool they would use again. Keep curiosity clicks, voluntary reminders and stated willingness to unlock separate. GitHub suggestions are qualitative feedback.

**Build a small playable study before a full wardrobe.** Start with a single scene and one signature action for the strongest concept. Compare the share of visitors who finish a portrait and return against a matched Mercury Yuzu session. If players stop after the first view, improve the experience before committing to a full rig. Share motion tests and limitations with each technical update.

[Suggest a shot or an original character study](https://github.com/trend29999/yuzu-softmotion/issues/new?template=character-study.yml) · [Explore Goddess Collection](https://uncensorcloud.com/goddess-collection/?utm_source=github&utm_medium=research&utm_campaign=softmotion_21)

## How to check the evidence

The [source table](../reports/character-interest.md) covers 11 game characters and seven subjects from history, literature and mythology. It uses 51 main-title Wikipedia time series from the [Wikimedia Analytics API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/examples/page-metrics.html), with all access methods and the user agent category. Count a subject only when all dates in the window are present. Redirects are excluded. Views can repeat. A language edition does not establish reader location.

Run `python tools/interest.py` to rebuild the table from [daily public aggregates](../reports/character-interest.json). These are external indicators. There is no studio visitor, transaction or account data in the study.
