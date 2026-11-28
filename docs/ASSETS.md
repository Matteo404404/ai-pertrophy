# Third-party assets and libraries

Licences read on each project's own page on the date given. The app is GPL-3.0-only.

| Name | Used for | Licence | Source | Read |
|---|---|---|---|---|
| Z-Anatomy, muscular system (`MuscularSystem100.fbx`, commit 4ef7d59) | 3D body model, `web/public/body.bin` (derivative) | CC BY-SA 4.0 | https://github.com/LluisV/Z-Anatomy (README and LICENSE on branch PC-Version) | 2026-11-28 |
| BodyParts3D | the anatomy data Z-Anatomy is built on | CC BY 4.0: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International" | https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html | 2026-11-28 |
| three.js 0.187 | 3D rendering, OrbitControls | MIT | https://github.com/mrdoob/three.js | 2026-11-28 |
| meshoptimizer 1.3 | mesh simplification in `web/scripts/build_body.mjs` (build time only, not shipped) | MIT | https://github.com/zeux/meshoptimizer | 2026-11-28 |

## The body model

`web/public/body.bin` is made by `web/scripts/build_body.mjs` from the Z-Anatomy FBX file: muscles grouped into the app's 16 muscle groups (both sides merged), deep muscles, fasciae, bursae, tendon sheaths, the eyes, larynx and pelvic floor removed, and every mesh simplified to about 104,000 triangles in total. It is a modified version and is shared under the same licence, CC BY-SA 4.0. The app shows the attribution in Settings, About.

Compatibility, as read on 2026-11-28:

- Creative Commons lists GPLv3 as a BY-SA-compatible licence for BY-SA 4.0, one way only (https://creativecommons.org/share-your-work/licensing-considerations/compatible-licenses/). The model is a separate data file shipped next to GPL code, kept under CC BY-SA 4.0 with attribution.
- F-Droid's inclusion policy: "All assets need to have valid legal licenses or be in the public domain" and "Non-functional assets including artwork and fonts can utilize less restrictive licenses" (https://f-droid.org/docs/Inclusion_Policy/).
- BodyParts3D alone lacks the latissimus dorsi and rectus abdominis (checked in its IS-A and PART-OF part lists), so it could not be used directly. z-anatomy.com loads only with scripts and was not used as a source; the Z-Anatomy licence notes linked from its LICENSE file are a Google document that was not read.
