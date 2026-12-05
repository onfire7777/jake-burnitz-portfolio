# Jake Burnitz Portfolio

The source for [jakeburnitz.me](https://jakeburnitz.me/), Jake Burnitz’s software developer portfolio. The homepage presents BurnOS, Mnemosyne, and the Universal AI Skills Library, each with an interactive 3D study and the sentence you would give it. Pressing the sentence moves the object and shows what comes back. The Mnemosyne study recalls a change to scrolling on an earlier version of the portfolio and links to [the original commit](https://github.com/onfire7777/jake-burnitz-portfolio/commit/75fac24a2c3f4fc435502b07fb23188fd44bdf69). His films follow the projects. Each section is a sheet of its own colour (BurnOS takes the blue of its orb), and on scroll each sheet slides over the one before it.

## Preview locally

Open `site/index.html` directly from the checkout to preview the projects and their artwork offline. Spotify and YouTube require internet access.

For an HTTP preview, run this command from the repository root:

```sh
python3 -m http.server 8000 --directory site
```

Open [localhost:8000](http://localhost:8000/). The site serves its own fonts and artwork. The typewriter, the card index and the shelf of manuals respond to native scroll and to the sentence beside each one, which is a native disclosure and works from the keyboard and without JavaScript. Reduced-motion and fallback modes show rendered poses of the same objects. The soundtrack in the masthead loads Spotify after the initial render. The browser and Spotify determine autoplay and preview availability.

## Edit and deploy

Edit project copy and links in `site/index.html` and layout in `site/developer.css`, where each sheet sets its own colours near the top of the file. `site/developer.js` opens videos in a dialog and measures the sheets so they can stick; the sticking, the shade on a covered sheet, the rising titles and the drawn rules are CSS, tied to native scroll and limited to transforms and opacity. Reduced motion turns all of it off and leaves a plain page. The soundtrack uses `site/developer-music.js`. Cloudflare routing and static assets are configured in `wrangler.toml`.

To publish changes from an authorized Cloudflare account:

```sh
npx wrangler deploy
```

## Type

The site is set in three open-source faces, each under the SIL Open Font License: [Besley](https://github.com/indestructible-type/Besley) by Owen Earl, a Clarendon, for the name and the titles; [Special Gothic](https://github.com/google/fonts/tree/main/ofl/specialgothic) by Alistair McCready for text; and [TT2020](https://github.com/ctrlcctrlv/TT2020) by Fredrick Brennan, a typewriter face, for commands and commit hashes. The files in `site/assets/type/` are Latin subsets made with `pyftsubset`, and each sits beside its licence. None of the three licences reserves the font name, so the subsets keep their names.

## Project graphics

Each project has one object a visitor can read without knowing the software. BurnOS is a typewriter with a microphone where the keys would be: it types the planning brief from the sentence beside it, one letter at a time as the page scrolls. Mnemosyne is a card index that hands back one typed card with its source. The skills library is a shelf of manuals with a pointer on a rail that stops at one of them.

The three studies share one WebGL canvas. `artwork/studies/objects.js` defines the geometry and articulation. `artwork/studies/studio.js` supplies the camera, lighting, and materials.

Every word on the objects is typeset, not drawn in the scene. `artwork/studies/labels.html` sets the typed sheet, the index card, the guide tabs, the spines and the plates in the site's own faces and in TT2020 Style E, a second cut of the typewriter face kept in `artwork/type/` because only the objects use it. `artwork/studies/bake-labels.mjs` photographs that page into one WebP sheet per object in `site/assets/developer/`. It also writes `artwork/studies/labels.json`: where each label sits, the line and letter pitch of the typed sheet, which the typewriter types to, and a digest of each sheet. The digest goes into the sheet's address, so a new sheet is never read from an old cache. The spines carry the names of fifteen neighbouring skills from the library, in folder order. `artwork/studies/shelf.js` lists them with the length of each one's `SKILL.md`, which sets how thick its manual is, and the number of files in its folder, which sets how tall it stands.

With Playwright available, rebuild in this order. The bake reads the repository directly; the render needs the site served locally.

```sh
node artwork/studies/bake-labels.mjs    # after changing labels.html or shelf.js
node artwork/studies/build.mjs          # after changing any source or the labels
node artwork/studies/render-poses.mjs http://localhost:8000
```

The last command redraws the six fallback WebP images from the same scene. Images are cached for a day, so raise the `?v=` number on their addresses in `site/index.html` and `site/404.html` when they change. The bake and the render accept the same `PLAYWRIGHT_MODULE` and `CHROME_BIN` environment variables as the studio capture tools.

The controller in `site/project-studies.js` selects the visible study and respects reduced motion and data-saving preferences. It also times its own frames. If four in a row take longer than 50 ms, which is what happens when a browser has no graphics chip to draw on, it keeps to the stills for the rest of the visit, so the objects never cost the page its scrolling.

## Prior studio artwork

The following sections document the previous studio edition and the source art retained in this repository.

The recorder supports horizontal drag, keyboard arrows, and an exploded view. A transparent still from the browser renderer appears first. On supported devices the scene becomes a live 3D model with rotating spindles and an articulated housing. The image turntable remains available if WebGL is unavailable. Reduced motion starts with still artwork and offers explicit control. The original turntable and recorder geometry come from `artwork/render_studio.py`.

To reproduce the artwork, use Python 3.11 with `bpy==4.5.9` and Pillow. From the repository root, run:

```sh
for scene in recorder voice memory benchmark; do
  python artwork/render_studio.py "$scene" site/assets/studio
done
python artwork/render_studio.py recorder site/assets/studio/recorder --turntable
python artwork/render_studio.py recorder site/assets/studio/recorder --turntable --exploded
```

## Signal Path

The Studio section follows a copper ribbon through a tape reel, a memory stack, and a film gate. Native CSS drives the transitions between chapters. In each visible chapter, WebGL draws the mechanism in three dimensions. The image layers provide a fallback. Reduced-motion and short-screen layouts show the four chapters in reading order. The silent film loads on playback and pauses when it leaves view.

`artwork/build_signal_sources.py` creates the three native SolidCraft designs, the EffectCraft signal traces, and a FilmCraft sequence using the portfolio’s existing video stills. With those three MCP helpers configured in Codex, regenerate the production inputs and render the responsive layers using:

```sh
python3 artwork/build_signal_sources.py "/tmp/signal-path-sources"
python artwork/render_signal.py "/tmp/signal-path-sources" site/assets/signal
```

The live studio film is a separate Gemini-generated macro shot. FilmCraft trims the shot and removes its audio. EffectCraft composites the opening title and animates its fade. The published H.264 edit, poster, and timed visual descriptions are in `site/assets/signal/`.

The full-page installation carries the tape from the opening recorder to the project meters, contact print and seven-socket patch panel. FilmCraft cuts the reel, plate and aperture inserts from the original Gemini film. EffectCraft applies the emulsion and moving light, renders eight exposures, and prints the copper edge that follows the entire page. DesignCraft lays out the three meter faces and VectorCraft draws the JB monogram.

To rebuild the installation, place the original shot at `Gemini Signal Path.mp4` in the Craft project directory and generate the models and traces as above. Then run the following commands with the same directory:

```sh
python artwork/build_signal_sources.py "/tmp/signal-path-sources" --contact-print
python artwork/build_signal_sources.py "/tmp/signal-path-sources" --studio-identity
python artwork/render_signal.py "/tmp/signal-path-sources" site/assets/installation --installation
```


## Live sculpture and lighting

The portfolio sections share an off-white studio surface. Each of the four copper joins returns to the same rail at both ends, including while its mesh flexes. A single WebGL2 renderer draws the visible models into their clipped page canvases. The site fetches models on approach, pauses off-screen scenes, and respects the 3D motion switch, reduced motion, and data-saving preferences.

`artwork/web/spatial-motion.js` articulates the mechanisms. The reel spins around its axle, the memory rack opens along guide rods, and the film advances in its carriage. Focusing an external link moves the cable to that outlet. The filmstrip uses the eight EffectCraft exposures on one curved surface. The surface finish, photographed studio reflections and soft cast shadows use physically based materials. The lighting source is documented in [STUDIO-LIGHT-LICENSE.md](artwork/STUDIO-LIGHT-LICENSE.md).

The deployable models and browser bundle are included in `site/assets/`. To rebuild them, use the same Blender Python environment as the poster render, the original Craft workspace, and Node:

```sh
npm ci
python artwork/export_studio_models.py site/assets/models
python artwork/export_splice_models.py site/assets/models
python artwork/render_signal.py "/path/to/Signal Path" site/assets/models --models
npm run build:spatial
```

After changing the models or lighting, serve the site locally and run `artwork/web/capture-posters.mjs` with Node. The script accepts the preview URL and documents how to select an installed Chromium browser and Playwright module. It regenerates the transparent first frames in `site/assets/posters/` from the same cameras, lighting and materials that visitors see.
