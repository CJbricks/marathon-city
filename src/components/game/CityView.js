"use client";

// Shows the painted city. The sky, mountains, and prairie are one texture
// that stays put. The lots and buildings are a second texture, and only
// that one follows a drag or a pinch. Both start at the size from
// gridFit.js: the whole 1280×1000 picture fits inside the view, so a tall
// phone does not zoom the diamond off the sides. A city with a ring past
// that square fits the bigger diamond instead, on a phone and on a desktop
// window, so the outer lots are not cut off. Pinching in past 1× snaps
// to 1, 2, 3… so the pixels stay square. Each snap keeps the picture pixel
// between the fingers under the fingers, then clamps the pan so the diamond
// cannot leave the screen. Zooming back to the opening fit recenters it.
// The crane, the plane, the parade, the transit lines, the streak vehicles,
// and the walkers are drawn in the same picture pixels as the buildings.
// Buildings are their own sprites, sorted by how close they are. A car is
// drawn in the gap before any building that is in front of it, so it
// disappears behind that building instead of sitting on the roof. None of
// the movers call paintScene, so the skyline stays cached.
//
// Which drawings are in the texture comes from the save's city name
// ("Denver" or "Austin"). That name is the theme. The pinch math does
// not know it. Austin at dusk adds a few bat rectangles over the bridge.
// They are an overlay, like the cars: the city texture is not repainted
// just to flap a wing. Denver never enters that branch.
//
// Share my city asks this view for a PNG. For that one render the sky and
// the grid move to a 4:5 frame at scale 1, then the pinch is put back
// before the browser paints. The pointer listeners are not replaced. The
// menu, the bottom bar, and the rotate buttons are HTML, so they are not
// in the picture. The grid is already turned, so the PNG shows that view.
//
// Q and E, and the two buttons, turn the view 90 degrees. The turn is
// remembered on this device. It is not written onto the save. The grid
// fades for a moment. The sky stays. Pinch zoom still anchors on a
// picture pixel: the diamond's box does not change when the lots move.
// The wheel listener sits on this box, not on the canvas. The rotate
// buttons are painted on top of the canvas, and a wheel on a button
// never reached the canvas, so desktop zoom died in the grass under
// the city. The phone pinch is still the pointer path.
//
// A tap that barely moves, and is not a pinch, asks landmarkHit which
// sprite box contains that picture pixel. The box is the one just
// uploaded, so a turn and a flip are already in it. A drag past the
// slop still pans, and the wheel still zooms. The card is HTML, so it
// is not in the share PNG.

import { useEffect, useRef, useState } from "react";
import { landmarkName } from "@/lib/landmarkNames";
import LandmarkPopup from "./LandmarkPopup";
import {
  isTap,
  pickLandmark,
  popupForProp,
  scenePoint,
  spriteBounds,
} from "./landmarkHit";
import { Application, Container, Graphics, Sprite, Texture } from "pixi.js";
import { lightingAt, lightingAtMinutes } from "@/lib/lighting";
import rules from "@/lib/rules";
import { shareFrame } from "@/lib/shareCity";
import { dustPuffs } from "./dust";
import { hex } from "./pixelPen";
import { beginCityShare } from "./shareCapture";
import {
  normalizeQuarter,
  orientCity,
  readStoredQuarter,
  rotateLot,
  storeQuarter,
} from "./rotation";
import { MAP_TILES, frameForMap, withProjectFrame } from "./sceneLayout";
import { themeFor } from "./themes";
import { CITY_BOUNDS, bostonOpening, clampCityPan, fitCityBounds, gridPlacement, placeZoom, stepZoom } from "./gridFit";
import { drawFlyover } from "./planeBanner";
import { CONFETTI, drawCrane, drawParade, drawPopulation, drawTransitMarks, drawTransitMovers } from "./overlaySprites";
import {
  DEPTH_BUCKETS,
  HORIZON_Y,
  SCENE_H,
  SCENE_W,
  bucketIndex,
  fitBackdropExtras,
  listProps,
  paintExtendedBackdrop,
  paintGroundPixels,
  paintPropPixels,
  project,
  propDepth,
  themeSkyStop,
} from "./pixelScene";

const DUST_LIGHT = 0xfff3c4;
const DUST_DARK = 0xc4a574;

function packRgb([r, g, b]) {
  return (r << 16) + (g << 8) + b;
}

// Flat color behind the detailed picture. It covers any gap the 1280×1000
// scene does not reach, with sky at the top and sandy ground at the bottom.
// horizonY is where that picture's own ground starts, so the flat sand
// meets the painted prairie instead of cutting across the mountains.
function drawFill(g, w, h, light, horizonY, groundHex = "#c4b56a") {
  g.clear();
  const horizon = Math.round(Math.max(0, Math.min(h, horizonY)));
  g.rect(0, 0, w, h).fill({ color: packRgb(light.sky[0]) });
  if (horizon < h) {
    // Same prairie color as the painted ground, including the time-of-day
    // tint, so a gap does not show up as a lighter stripe. Denver's near
    // ground is the tan this used to hard-code.
    const tint = light.ambient || [1, 1, 1];
    const sand = hex(groundHex).map((v, i) => Math.round(Math.max(0, Math.min(255, v * (tint[i] ?? 1)))));
    g.rect(0, horizon, w, h - horizon).fill({ color: packRgb(sand) });
  }
}

// Bats are a handful of rectangles. The bridge texture cannot flap them:
// that picture is cached until the lighting phase changes. Nine bats, three
// rects each, only while Austin is at dusk or night.
function drawBatSwarm(g, x, y, now, nightSky) {
  g.clear();
  const [cx, cy] = project(x + 0.5, y + 0.5, 50);
  // Light enough to show on a night sky, dark enough to show on dusk.
  // Wings are two pixels tall. A one-pixel wing turned into a dash once
  // the picture was zoomed, and it stopped reading as a bat.
  const color = nightSky ? 0xe4d4c0 : 0x1a120c;
  for (let i = 0; i < 9; i += 1) {
    const up = Math.sin(now / 160 + i * 1.3) > 0;
    const ang = now / 1100 + (i / 9) * Math.PI * 2;
    const rad = 16 + (i % 4) * 9;
    const bx = Math.round(cx + Math.cos(ang) * rad * 1.6);
    const by = Math.round(cy + Math.sin(ang) * rad * 0.4);
    const lift = up ? -2 : 1;
    g.rect(bx - 1, by, 3, 2).fill({ color });
    g.rect(bx - 6, by + lift, 5, 2).fill({ color });
    g.rect(bx + 2, by + lift, 5, 2).fill({ color });
  }
}

function adoptTexture(sprite, canvas) {
  const texture = Texture.from(canvas);
  texture.source.scaleMode = "nearest";
  const previous = sprite.texture;
  sprite.texture = texture;
  if (previous && previous !== Texture.EMPTY) previous.destroy(true);
}

function canvasFromPixels(pixels, w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  const image = ctx.createImageData(w, h);
  image.data.set(pixels);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// ?time=22:00 previews a clock hour without waiting for it. The live view
// still uses the device clock when the query is absent.
function viewClock() {
  const q = new URLSearchParams(window.location.search).get("time");
  if (q && /^\d{1,2}:\d{2}$/.test(q)) {
    const [h, m] = q.split(":").map(Number);
    return lightingAtMinutes(h * 60 + m);
  }
  return lightingAt(new Date());
}


// About 18% of finger spread is one click on the zoom ladder. A smaller
// wobble is ignored so a shaky pinch does not skip a step.
const PINCH_STEP_RATIO = 1.18;

function RotateMark({ way }) {
  // A corner arrow. The head says which way the view turns. The right
  // button is that same shape, flipped. currentColor is the button
  // text, white in both themes. The border is what picks up the theme.
  const flip = way === "right" ? "translate(16 0) scale(-1 1)" : undefined;
  return (
    <svg width="22" height="22" viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
      <g transform={flip}>
        <polygon points="1,5 6,1 6,9" fill="currentColor" />
        <rect x="5" y="4" width="6" height="2" fill="currentColor" />
        <rect x="10" y="4" width="2" height="6" fill="currentColor" />
        <rect x="5" y="9" width="7" height="2" fill="currentColor" />
      </g>
    </svg>
  );
}

export default function CityView({ city, fx, celebrate, theme = "Denver", viewRef }) {
  const hostRef = useRef(null);
  const [quarter, setQuarter] = useState(readStoredQuarter);
  const [pick, setPick] = useState(null);
  const stateRef = useRef({ city, fx, celebrate, theme, quarter });
  // The share button lives in Game.js. The Pixi app only exists after
  // boot(), so the handle is published from there and cleared on the way
  // out. The ref is stored in an effect, not during render: reading it
  // while rendering is what the lint rule rejects. A tap before boot
  // finishes gets "not ready".
  const viewRefHolder = useRef(null);

  useEffect(() => {
    stateRef.current = {
      city,
      fx,
      celebrate,
      theme,
      quarter,
      // Remember which view the card was opened on. A later turn, or a
      // different save, fails the check in render and the card is not
      // drawn. The rotate buttons do not go through this function.
      openLandmark(next) {
        if (!next) {
          setPick(null);
          return;
        }
        const view = stateRef.current;
        setPick({ ...next, quarter: view.quarter, theme: view.theme, city: view.city });
      },
    };
    viewRefHolder.current = viewRef;
  }, [city, fx, celebrate, theme, viewRef, quarter]);

  // The card remembers the quarter and the city it was aimed at. A turn
  // clears it in the handlers below. This check is what hides it on the
  // same render, before that clear lands, and when a different save
  // arrives. The buttons still rotate: they are not inside the card.
  const popup = pick && pick.quarter === quarter && pick.theme === theme && pick.city === city ? pick : null;

  useEffect(() => {
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || event.target?.isContentEditable) return;
      const key = event.key.toLowerCase();
      if (key !== "q" && key !== "e") return;
      event.preventDefault();
      setPick(null);
      setQuarter((current) => {
        const next = normalizeQuarter(current + (key === "q" ? -1 : 1));
        storeQuarter(next);
        stateRef.current = { ...stateRef.current, quarter: next };
        return next;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const turn = (direction) => {
    setPick(null);
    setQuarter((current) => {
      const next = normalizeQuarter(current + direction);
      storeQuarter(next);
      stateRef.current = { ...stateRef.current, quarter: next };
      return next;
    });
  };

  useEffect(() => {
    const host = hostRef.current;
    let dead = false;
    let application;
      const pointers = new Map();
      const downs = new Map();
      let gesturePinch = false;
    // The picture pixel between the fingers, remembered for the whole pinch.
    // Scale steps re-anchor that pixel. It is cleared when one finger lifts.
    let pinch = null;
    let painted = "";
    let texBytes = 0;
    let frames = 0;
    let fpsStamp = performance.now();

    const boot = async () => {
      application = new Application();
      await application.init({
        background: 0x5b8fd6,
        resizeTo: host,
        antialias: false,
        preference: "webgl",
        roundPixels: true,
        // One canvas pixel per CSS pixel, and no retina backing store.
        // A device-pixel buffer would be three times as wide on a phone
        // and the browser would scale it back down, which softens the
        // blocks. globals.css pins the canvas to its box (width and
        // height 100%), so Safari still fills the screen.
        resolution: 1,
        autoDensity: false,
      });
      if (dead) {
        try {
          application.destroy(true, { children: true });
        } catch {
          // Init finished after unmount. Nothing on screen to keep.
        }
        return;
      }
      // touch-action: none is also in globals.css. Both are set because
      // iOS Safari will scale the page on a pinch if the canvas itself
      // does not opt out. gesturestart / gesturechange below are the
      // other half of that: preventDefault stops the browser zoom that
      // touch-action does not catch on every iPhone OS.
      application.canvas.style.touchAction = "none";
      application.canvas.style.imageRendering = "pixelated";
      // The rotate buttons are siblings of this canvas, pinned to the
      // bottom of this box. They are not in the grid container, so a
      // pan or a pinch does not take them with the city. Without a
      // stacking level the canvas, appended later, sits on top of them
      // and the taps never land.
      application.canvas.style.position = "absolute";
      application.canvas.style.zIndex = "0";
      host.appendChild(application.canvas);

      const fill = new Graphics();
      const backdrop = new Container();
      const skySprite = new Sprite(Texture.EMPTY);
      backdrop.addChild(skySprite);
      const world = new Container();
      // Lawns and streets. Everything with height lives in `depth`, sorted
      // so a closer building is drawn after the car it should hide.
      const groundSprite = new Sprite(Texture.EMPTY);
      const depth = new Container();
      depth.sortableChildren = true;
      const marks = new Graphics();
      marks.zIndex = 0.25;
      depth.addChild(marks);
      // 0..63 is the original map. A ring can need a negative depth (the
      // far side) or one past 63 (the near side). Those buckets are made
      // the first time a car asks for them. The zIndex is still the
      // floored depth plus a half, so a tower in front still covers the car.
      const buckets = new Map();
      const makeBucket = (i) => {
        const g = new Graphics();
        g.zIndex = i + 0.5;
        depth.addChild(g);
        buckets.set(i, g);
        return g;
      };
      for (let i = 0; i < DEPTH_BUCKETS; i += 1) makeBucket(i);
      // The crane and the dust share one object so they stay on the lot
      // that is going up, just in front of that building.
      const siteFx = new Graphics();
      depth.addChild(siteFx);
      // Above the bridge, under any building closer to the camera. zIndex
      // is set when the bridge is known. Denver leaves this object empty.
      const bats = new Graphics();
      depth.addChild(bats);
      world.addChild(groundSprite, depth);
      const propSprites = new Map();
      const usedBuckets = new Set();
      const layerFor = (key) => {
        const i = bucketIndex(key);
        let g = buckets.get(i);
        if (!g) g = makeBucket(i);
        usedBuckets.add(i);
        return g;
      };
      const screenFx = new Graphics();
      application.stage.addChild(fill, backdrop, world, screenFx);
      const bits = [];

      // Contain, not cover. Covering a tall phone scaled the diamond up
      // until both corners left the 390px width. gridPlacement fits the
      // picture inside the view instead. The backdrop is placed once per
      // resize and then stays. Only `world` is dragged and pinched.
      // `placed` stays the contain-fit. `zoom` is the grid scale, which
      // steps through whole numbers once the user goes past 1×. The pan
      // is not left behind when that scale jumps: placeZoom keeps the
      // focal pixel under the fingers, and clampCityPan runs after every
      // zoom and every drag.
      // Boston opens on the diamond, not on the whole picture. The shared
      // contain-fit left that city small in a field of sand. The backdrop
      // gets the same frame so the shore stays above the roofs.
      // A city that fits uses the same opening frame as before, including
      // Boston's shore camera. A ring uses the bigger diamond so the outer
      // lots, the roofs, and the lip all land on screen.
      let viewBounds = CITY_BOUNDS;
      const frameFor = () => {
        const w = application.screen.width;
        const h = application.screen.height;
        const frame = frameForMap(stateRef.current.city?.map);
        if (frame.standard) {
          viewBounds = CITY_BOUNDS;
          if (stateRef.current.theme === "Boston") return bostonOpening(w, h);
          return gridPlacement(w, h);
        }
        viewBounds = frame.bounds;
        return fitCityBounds(w, h, frame.bounds);
      };
      let placed = frameFor();
      let zoom = placed.scale;
      let panX = placed.x;
      let panY = placed.y;
      const applyPlace = (container) => {
        container.scale.set(placed.scale);
        container.position.set(placed.x, placed.y);
      };
      const placeWorld = () => {
        world.scale.set(zoom);
        // At 2× and up, a fractional camera makes nearest-neighbor pixels
        // shimmer. The pan itself keeps the fraction so a slow drag still
        // adds up, and so the next focal-point solve stays exact. Only
        // the position we hand to Pixi is rounded, by less than one pixel.
        if (Number.isInteger(zoom)) world.position.set(Math.round(panX), Math.round(panY));
        else world.position.set(panX, panY);
        // Same idea as dataset.fps below: a readout of the camera, so a
        // pinch test can see the scale without reaching into Pixi.
        host.dataset.gridScale = String(zoom);
        host.dataset.gridX = String(panX);
        host.dataset.gridY = String(panY);
      };
      let cameraSpan = "";
      const fit = () => {
        placed = frameFor();
        applyPlace(backdrop);
        zoom = placed.scale;
        panX = placed.x;
        panY = placed.y;
        placeWorld();
      };
      fit();
      application.renderer.on("resize", fit);
      const observer = new ResizeObserver(() => {
        const rect = host.getBoundingClientRect();
        const w = Math.max(1, Math.floor(rect.width));
        const h = Math.max(1, Math.floor(rect.height));
        if (w !== application.screen.width || h !== application.screen.height) {
          application.renderer.resize(w, h);
        }
      });
      observer.observe(host);

      let skyKey = "";
      let fillKey = "";
      let groundKey = "";
      let marksKey = "";
      let batKey = "";
      // orientCity copies every lot. The ticker calls paint every frame,
      // so the copy is reused until the city object or the quarter changes.
      let orientedSource = null;
      let orientedQuarter = -1;
      let orientedCity = null;
      const forView = (source, q) => {
        if (source === orientedSource && q === orientedQuarter && orientedCity) return orientedCity;
        orientedSource = source;
        orientedQuarter = q;
        orientedCity = orientCity(source, q);
        return orientedCity;
      };
      let sawQuarter = false;
      let fadeStart = 0;
      // Screen boxes of the building sprites. A mover behind one of these
      // is not drawn, so a narrow tower still hides the sidewalk it rises over.
      // hitBoxes is the same rectangles, used when a tap asks what it hit.
      const occluders = [];
      const hitBoxes = [];
      const placeProp = (sprite, crop, mirror, drawScale) => {
        // A negative scale draws the crop to the left of the anchor.
        // Parking the anchor on the right edge keeps the building on
        // the same lot. The pixels inside are swapped left to right.
        // drawScale is 1 for every city that fits in the picture. A city
        // so large the texture would pass 4096 is drawn smaller and this
        // scale puts it back on the lot.
        const mag = 1 / (drawScale > 0 ? drawScale : 1);
        sprite.scale.y = mag;
        if (mirror) {
          sprite.scale.x = -mag;
          sprite.position.set(crop.x + crop.w * mag, crop.y);
        } else {
          sprite.scale.x = mag;
          sprite.position.set(crop.x, crop.y);
        }
      };
      const upload = (live, light, themeName) => {
        const quarterNow = live.viewQuarter || 0;
        const frame = frameForMap(live.map);
        const groundSig = `${themeName}|${light.phase}|q${quarterNow}|${live.map?.tiles}|${live.map?.period}|${frame.u0}|${frame.v0}|${frame.u1}|${frame.v1}|${frame.width}|${frame.height}`;
        if (groundSig !== groundKey) {
          groundKey = groundSig;
          adoptTexture(
            groundSprite,
            canvasFromPixels(paintGroundPixels(live, light, { theme: themeName }), frame.width, frame.height),
          );
          // minX/minY are 0 and the scale is 1 when the city fits, so the
          // ground stays at the corner of the world, where it always was.
          groundSprite.position.set(frame.minX, frame.minY);
          groundSprite.scale.set(1 / frame.drawScale);
          texBytes = frame.width * frame.height * 4;
        }
        // Each prop keeps its own signature. A story going up repaints
        // that one building. A lighting change repaints all of them,
        // because the phase is part of the signature. Cars are not.
        const props = listProps(live);
        const alive = new Set();
        let propBytes = 0;
        for (const prop of props) {
          alive.add(prop.id);
          const sig = `${themeName}|${light.phase}|q${quarterNow}|${prop.mirror ? 1 : 0}|${prop.sig}|s${frame.drawScale}`;
          let sprite = propSprites.get(prop.id);
          if (sprite && sprite.propSig === sig) {
            sprite.zIndex = prop.depth;
            propBytes += sprite.propBytes || 0;
            continue;
          }
          const crop = paintPropPixels(prop, light, themeName, live.map);
          if (!crop) {
            if (sprite) {
              depth.removeChild(sprite);
              const previous = sprite.texture;
              sprite.destroy();
              if (previous && previous !== Texture.EMPTY) previous.destroy(true);
              propSprites.delete(prop.id);
            }
            continue;
          }
          if (!sprite) {
            sprite = new Sprite(Texture.EMPTY);
            depth.addChild(sprite);
            propSprites.set(prop.id, sprite);
          }
          adoptTexture(sprite, canvasFromPixels(crop.data, crop.w, crop.h));
          placeProp(sprite, crop, prop.mirror, frame.drawScale);
          sprite.zIndex = prop.depth;
          sprite.propSig = sig;
          sprite.propBytes = crop.w * crop.h * 4;
          propBytes += sprite.propBytes;
        }
        for (const [id, sprite] of propSprites) {
          if (alive.has(id)) continue;
          depth.removeChild(sprite);
          const previous = sprite.texture;
          sprite.destroy();
          if (previous && previous !== Texture.EMPTY) previous.destroy(true);
          propSprites.delete(id);
        }
        const sig = `${groundSig}|${props.length}|${propBytes}`;
        if (sig !== painted) {
          painted = sig;
          host.dataset.texBytes = String(texBytes + propBytes);
        }
        occluders.length = 0;
        hitBoxes.length = 0;
        for (const prop of props) {
          const sprite = propSprites.get(prop.id);
          const texture = sprite?.texture;
          if (!texture || texture === Texture.EMPTY || !texture.width) continue;
          // scale.x is negative only for an ordinary building at 90° or
          // 270°. Landmarks stay at 1, so this left edge matches the
          // unflipped pixels. spriteBounds is the same math the tap uses.
          // drawScale is 1 when the city fits, so the box is the texture.
          const drawn = 1 / (frame.drawScale > 0 ? frame.drawScale : 1);
          const bounds = spriteBounds(
            sprite.position.x,
            sprite.position.y,
            texture.width * drawn,
            texture.height * drawn,
            sprite.scale.x,
          );
          occluders.push({ depth: prop.depth, ...bounds });
          hitBoxes.push({
            depth: prop.depth,
            ...bounds,
            popup: popupForProp(prop, live),
          });
        }
      };

      const paint = () => {
        const { city: live, fx: liveFx, theme: themeName = "Denver", quarter: rawQuarter = 0 } = stateRef.current;
        const viewQuarter = normalizeQuarter(rawQuarter);
        const source = liveFx?.city || live;
        if (!source) return;
        // Check before forView, which stores the quarter it just applied.
        // The fade is a dip of the grid only. Spinning every sprite for
        // real would mean a new picture per frame. The sky stays put.
        const turned = sawQuarter && viewQuarter !== orientedQuarter;
        if (turned) fadeStart = performance.now();
        sawQuarter = true;
        const shown = forView(source, viewQuarter);
        const fadeT = fadeStart ? Math.min(1, (performance.now() - fadeStart) / 180) : 1;
        world.alpha = fadeStart ? 0.35 + 0.65 * fadeT : 1;
        host.dataset.quarter = String(viewQuarter);
        const light = viewClock();
        const themeObj = themeFor(themeName);
        // Theme or ring size. A city that fits has u0 0 and u1 equal to
        // tiles, so this stays put and the opening camera is not reset
        // on every frame. Boston still gets its own frame inside fit().
        const spanKey = `${themeName}|${shown.map?.u0 ?? 0}|${shown.map?.v0 ?? 0}|${shown.map?.u1 ?? shown.map?.tiles ?? 0}|${shown.map?.v1 ?? shown.map?.tiles ?? 0}`;
        if (spanKey !== cameraSpan) {
          cameraSpan = spanKey;
          fit();
        }
        const skyTop = themeSkyStop(light, themeObj, 0);
        const [r, g, b] = skyTop;
        application.renderer.background.color = (r << 16) + (g << 8) + b;
        const key = `${themeName}|${light.phase}|${Math.round(application.screen.width)}|${Math.round(application.screen.height)}|${Math.round(placed.y)}|${placed.scale.toFixed(4)}`;
        if (key !== fillKey) {
          fillKey = key;
          const shownLight = themeObj.sky
            ? { ...light, sky: [0, 1, 2].map((i) => themeSkyStop(light, themeObj, i)) }
            : light;
          drawFill(
            fill,
            application.screen.width,
            application.screen.height,
            shownLight,
            placed.y + HORIZON_Y * placed.scale,
            themeObj.ground.near,
          );
        }
        // Grow the pinned picture until it covers the screen, but keep the
        // 1280×1000 block on the same spot as the grid. A drag moves the
        // grid only. The extra sky and ground stay here. fitBackdropExtras
        // stops that picture from passing the GPU's texture limit.
        const extra = fitBackdropExtras(
          Math.ceil(Math.max(0, placed.y) / placed.scale),
          Math.ceil(Math.max(0, application.screen.height - (placed.y + SCENE_H * placed.scale)) / placed.scale),
          Math.ceil(Math.max(0, placed.x) / placed.scale),
          Math.ceil(Math.max(0, application.screen.width - (placed.x + SCENE_W * placed.scale)) / placed.scale),
        );
        const nextSky = `${themeName}|${light.phase}|${extra.top}|${extra.bottom}|${extra.left}|${extra.right}`;
        if (nextSky !== skyKey) {
          skyKey = nextSky;
          adoptTexture(skySprite, paintExtendedBackdrop(light, extra.top, extra.bottom, extra.left, extra.right, themeName));
          skySprite.position.set(-extra.left, -extra.top);
        }
        // Crane, dust, cars, and bats call project(). A ring paints with the
        // far corner shifted onto the prairie. A city that fits sets the
        // same origin the picture has always used, then puts it back.
        // celebrating and frameNow stay out here. The confetti and the
        // plane run after the frame is restored, and they read both.
        const celebrating = stateRef.current.celebrate;
        const frameNow = performance.now();
        withProjectFrame(frameForMap(shown.map), () => {
        upload(shown, light, themeName);
        const tiles = source.map?.tiles || MAP_TILES;
        let site = null;
        if (liveFx?.crane) {
          const [x, y] = rotateLot(liveFx.crane.x, liveFx.crane.y, viewQuarter, tiles, 1);
          site = { ...liveFx.crane, x, y };
        } else {
          site = shown.buildings?.find((building) => building.status === "in_progress");
        }
        if (site) {
          // Just in front of this lot, and behind any building closer to
          // the camera. The bucket for this depth is 0.5 above the integer,
          // so 0.25 keeps the crane between its own building and the cars.
          siteFx.zIndex = propDepth(site.x, site.y, 1) + 0.25;
          const bob = Math.round(Math.sin(performance.now() / 420) * 4);
          const stories = site.stories ?? site.targetStories ?? site.storiesBuilt ?? 2;
          drawCrane(siteFx, site.x, site.y, stories, bob);
          if (liveFx?.dust) {
            const puffs = dustPuffs(performance.now(), {
              west: project(site.x, site.y + 1, 0),
              east: project(site.x + 1, site.y, 0),
              south: project(site.x + 1, site.y + 1, 0),
            });
            for (const puff of puffs) {
              if (!puff.s) continue;
              siteFx.rect(puff.x, puff.y, puff.s, puff.s).fill({ color: puff.tone ? DUST_DARK : DUST_LIGHT });
              // A second pixel makes the speck read as a puff instead of a dot
              // on the pavement. Still a rectangle, still the same eight slots.
              if (!puff.tone) siteFx.rect(puff.x + 6, puff.y - 4, 4, 4).fill({ color: 0xfff6d0 });
            }
          }
        } else {
          siteFx.clear();
        }
        const transitKey = `q${viewQuarter}|${(shown.transit || []).map((piece) => `${piece.mode}:${piece.index}`).join(",")}`;
        if (transitKey !== marksKey) {
          marksKey = transitKey;
          drawTransitMarks(marks, shown);
        }
        for (const i of usedBuckets) buckets.get(i).clear();
        usedBuckets.clear();
        drawTransitMovers(layerFor, shown, frameNow, occluders);
        drawPopulation(layerFor, shown, frameNow, occluders);
        if (celebrating) drawParade(layerFor, shown, frameNow, occluders);
        // Dusk and night only. A midday clear would run every frame on a
        // Denver city for no reason, so the object is wiped once, when the
        // swarm goes away, and then left alone.
        const nightBats = themeName === "Austin" && (light.windowLight >= 0.5 || light.stars >= 0.3);
        if (nightBats) {
          const bridge = (shown.landmarks || []).find((mark) => mark.key === "unionStation");
          if (bridge) {
            const nextBat = `${bridge.x}:${bridge.y}`;
            if (nextBat !== batKey) {
              batKey = nextBat;
              bats.zIndex = propDepth(bridge.x, bridge.y, 1) + 0.15;
            }
            drawBatSwarm(bats, bridge.x, bridge.y, frameNow, light.stars > 0.7);
          } else if (batKey) {
            bats.clear();
            batKey = "";
          }
        } else if (batKey) {
          bats.clear();
          batKey = "";
        }
        });
        screenFx.clear();
        if (liveFx?.plane) {
          // Screen pixels, not city pixels. The cloth is towed from the
          // tail in this same pass, so the quote cannot sit under the
          // plane as a separate page element. `now` is the ticker clock:
          // the propeller and the ripple keep moving even when progress
          // is held still for a screenshot.
          drawFlyover(screenFx, {
            width: application.screen.width,
            height: application.screen.height,
            progress: liveFx.plane.progress,
            direction: liveFx.plane.direction,
            quote: liveFx.plane.quote,
            now: frameNow,
            theme: themeName,
          });
        }
        if (celebrating) {
          const w = application.screen.width;
          const h = application.screen.height;
          const count = rules.raceDay.confetti;
          while (bits.length < count) {
            bits.push({
              x: Math.random() * w,
              y: Math.random() * h,
              vy: 0.8 + Math.random() * 1.4,
              c: CONFETTI[bits.length % CONFETTI.length],
            });
          }
          for (const bit of bits) {
            bit.y += bit.vy;
            bit.x += Math.sin(bit.y * 0.08) * 0.4;
            if (bit.y > h) {
              bit.y = -4;
              bit.x = Math.random() * w;
            }
            screenFx.rect(Math.round(bit.x), Math.round(bit.y), 3, 3).fill({ color: bit.c });
          }
        }
        frames += 1;
        const now = performance.now();
        if (now - fpsStamp > 1000) {
          host.dataset.fps = String(frames);
          frames = 0;
          fpsStamp = now;
        }
      };
      application.ticker.add(paint);

      const canvas = application.canvas;
      // Pointer events are in page coordinates. The grid's pan is in
      // canvas pixels, and the canvas is not always at the top of the page
      // (the bottom bar sits under it). Subtract the canvas origin so the
      // focal point is the pixel the fingers are actually on.
      const canvasPoint = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        return { x: clientX - rect.left, y: clientY - rect.top };
      };
      const viewSize = () => ({
        screenW: application.screen.width,
        screenH: application.screen.height,
      });
      // scene, when passed, is the picture pixel a pinch is holding. Omit
      // it and the pixel currently under the focal point is the one held
      // (a mouse-wheel notch). Landing on the opening fit recenters.
      const applyZoom = (nextZoom, focal, scene) => {
        const next = placeZoom({
          panX,
          panY,
          zoom,
          nextZoom,
          focalX: focal.x,
          focalY: focal.y,
          sceneX: scene?.x,
          sceneY: scene?.y,
          fitScale: placed.scale,
          fitX: placed.x,
          fitY: placed.y,
          bounds: viewBounds,
          ...viewSize(),
        });
        zoom = next.zoom;
        panX = next.panX;
        panY = next.panY;
        placeWorld();
      };
      const applyPan = () => {
        const next = clampCityPan({ panX, panY, zoom, bounds: viewBounds, ...viewSize() });
        panX = next.panX;
        panY = next.panY;
        placeWorld();
      };
      const openLandmarkAt = (clientX, clientY) => {
        const focal = canvasPoint(clientX, clientY);
        const point = scenePoint(focal.x, focal.y, panX, panY, zoom);
        const hit = pickLandmark(point, hitBoxes);
        if (!hit?.popup) return;
        const themeName = stateRef.current.theme || "Denver";
        // A slot with no real name in this theme stays closed. Denver
        // does not have the library, and a blank title would be a bug.
        if (!landmarkName(themeName, hit.popup.key)) return;
        const rect = canvas.getBoundingClientRect();
        const hostRect = host.getBoundingClientRect();
        const cx = panX + (hit.x + hit.w / 2) * zoom;
        const cy = panY + (hit.y + hit.h / 2) * zoom;
        stateRef.current.openLandmark?.({
          key: hit.popup.key,
          run: hit.popup.run,
          anchorX: rect.left - hostRect.left + cx,
          anchorY: rect.top - hostRect.top + cy,
        });
      };
      const down = (event) => {
        // A right-click is not a tap. Touch events have button 0.
        if (event.button != null && event.button !== 0) return;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        downs.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointers.size >= 2) gesturePinch = true;
      };
      const move = (event) => {
        const prev = pointers.get(event.pointerId);
        if (!prev) return;
        if (event.cancelable) event.preventDefault();
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const pts = [...pointers.values()];
        if (pts.length >= 2) {
          gesturePinch = true;
          const a = canvasPoint(pts[0].x, pts[0].y);
          const b = canvasPoint(pts[1].x, pts[1].y);
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          const focal = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          if (!pinch) {
            // First sample of this pinch. Remember the picture pixel
            // between the fingers. Later snaps put that pixel back here,
            // even when the scale jumps from the phone fit to 2×.
            pinch = {
              dist: Math.max(dist, 1),
              sceneX: (focal.x - panX) / zoom,
              sceneY: (focal.y - panY) / zoom,
            };
            return;
          }
          const ratio = dist / pinch.dist;
          let nextZoom = zoom;
          if (ratio >= PINCH_STEP_RATIO) {
            nextZoom = stepZoom(zoom, placed.scale, 1);
            pinch.dist = dist;
          } else if (ratio <= 1 / PINCH_STEP_RATIO) {
            nextZoom = stepZoom(zoom, placed.scale, -1);
            pinch.dist = dist;
          }
          const atFit = Math.abs(zoom - placed.scale) <= 1e-4;
          if (nextZoom !== zoom) {
            applyZoom(nextZoom, focal, { x: pinch.sceneX, y: pinch.sceneY });
          } else if (!atFit) {
            // Fingers slid without spreading enough to change scale.
            // Keep the same sidewalk under the midpoint. The fit scale
            // stays centered; a one-finger drag is what pans it.
            const aimedX = panX + pinch.sceneX * zoom;
            const aimedY = panY + pinch.sceneY * zoom;
            if (Math.hypot(focal.x - aimedX, focal.y - aimedY) > 0.5) {
              applyZoom(zoom, focal, { x: pinch.sceneX, y: pinch.sceneY });
            }
          }
        } else {
          pinch = null;
          panX += event.clientX - prev.x;
          panY += event.clientY - prev.y;
          applyPan();
        }
      };
      const up = (event) => {
        const start = downs.get(event.pointerId);
        downs.delete(event.pointerId);
        pointers.delete(event.pointerId);
        if (pointers.size < 2) pinch = null;
        // Wait until every finger is up. A pinch ends with two lifts,
        // and the first lift must not open a card under the other finger.
        if (pointers.size > 0) return;
        const pinched = gesturePinch;
        gesturePinch = false;
        if (!isTap(start, { x: event.clientX, y: event.clientY }, pinched)) return;
        openLandmarkAt(event.clientX, event.clientY);
      };
      const cancel = (event) => {
        downs.delete(event.pointerId);
        pointers.delete(event.pointerId);
        if (pointers.size < 2) pinch = null;
        if (pointers.size === 0) gesturePinch = false;
      };
      let wheelAt = 0;
      const wheel = (event) => {
        event.preventDefault();
        const now = performance.now();
        // A trackpad fires a burst of wheel events for one flick. Taking
        // every event would jump from the fit scale to the cap.
        if (now - wheelAt < 180) return;
        wheelAt = now;
        const nextZoom = stepZoom(zoom, placed.scale, event.deltaY > 0 ? -1 : 1);
        if (nextZoom === zoom) return;
        applyZoom(nextZoom, canvasPoint(event.clientX, event.clientY));
      };
      // iOS Safari fires these for a pinch and will zoom the page unless
      // preventDefault runs. They are not pointer events, so the listener
      // has to be its own. passive: false is what allows preventDefault.
      const stopBrowserPinch = (event) => {
        event.preventDefault();
      };
      const gestureTargets = [canvas, host, document];
      const gestureOpts = { passive: false, capture: true };
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", cancel);
      // The rotate buttons are siblings of the canvas, inside this host,
      // and they sit in the grass under the diamond. A listener on the
      // canvas never sees a wheel whose target is one of those buttons.
      // On a short desktop window that grass is the bottom of the screen,
      // which is where the cursor rests, so zoom looked dead there and
      // alive over the buildings. Austin's lake was drawn in that same
      // band, which made the failure look like an Austin zoom bug.
      // Capture runs before the button. preventDefault keeps a ctrl+wheel
      // trackpad pinch from zooming the browser page. The iPhone pinch
      // does not come through here. It is the pointer handler above,
      // which still holds the picture pixel between the fingers and
      // still steps one whole zoom at a time.
      host.addEventListener("wheel", wheel, { passive: false, capture: true });
      for (const target of gestureTargets) {
        target.addEventListener("gesturestart", stopBrowserPinch, gestureOpts);
        target.addEventListener("gesturechange", stopBrowserPinch, gestureOpts);
      }
      const slot = viewRefHolder.current;
      if (slot) {
        slot.current = {
          // Synchronous on purpose. Game awaits the sheet afterwards.
          // Doing the copy here, before any await, keeps the tap alive
          // for iOS. The pinch is moved only for this render and put back
          // before the function returns, so the browser never paints it.
          share(meta) {
            const frame = shareFrame(viewBounds);
            const saved = [fill, backdrop, world, screenFx].map((layer) => ({
              layer,
              x: layer.position.x,
              y: layer.position.y,
              sx: layer.scale.x,
              sy: layer.scale.y,
              visible: layer.visible,
              alpha: layer.alpha,
            }));
            // A share during the fade would bake the dim grid into the PNG.
            world.alpha = 1;
            // The fill and the confetti are sized to the phone. On the
            // 4:5 frame they would cover the corner with the screen's
            // sky rectangle. The sky texture is the backdrop, and it
            // already covers this frame.
            fill.visible = false;
            screenFx.visible = false;
            backdrop.scale.set(frame.scale);
            backdrop.position.set(frame.panX, frame.panY);
            world.scale.set(frame.scale);
            world.position.set(frame.panX, frame.panY);
            try {
              return beginCityShare(application, meta, frame);
            } finally {
              for (const snap of saved) {
                snap.layer.scale.set(snap.sx, snap.sy);
                snap.layer.position.set(snap.x, snap.y);
                snap.layer.visible = snap.visible;
                snap.layer.alpha = snap.alpha;
              }
              try {
                application.render();
              } catch {
                // The ticker paints the next frame if this one could not.
              }
            }
          },
        };
      }
      host.cleanup = () => {
        observer.disconnect();
        canvas.removeEventListener("pointerdown", down);
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerup", up);
        canvas.removeEventListener("pointercancel", cancel);
        host.removeEventListener("wheel", wheel, { capture: true });
        for (const target of gestureTargets) {
          target.removeEventListener("gesturestart", stopBrowserPinch, gestureOpts);
          target.removeEventListener("gesturechange", stopBrowserPinch, gestureOpts);
        }
      };
    };

    boot();
    return () => {
      dead = true;
      const slot = viewRefHolder.current;
      if (slot) slot.current = null;
      host.cleanup?.();
      // React strict mode runs this cleanup before init's await resolves.
      // Destroying a half-started app throws, and the next mount still works.
      try {
        if (application?.renderer) application.destroy(true, { children: true });
      } catch {
        // Already gone.
      }
    };
  }, []);

  return (
    <div className="city-canvas" ref={hostRef}>
      {popup ? (
        <LandmarkPopup
          theme={theme}
          landmarkKey={popup.key}
          run={popup.run}
          anchorX={popup.anchorX}
          anchorY={popup.anchorY}
          onClose={() => setPick(null)}
        />
      ) : null}
      <div className="rotate-dock" data-quarter={quarter}>
        <button
          type="button"
          className="pixel-btn rotate-btn"
          aria-label="Rotate left"
          aria-keyshortcuts="Q"
          title="Rotate left (Q)"
          onClick={() => turn(-1)}
        >
          <RotateMark way="left" />
        </button>
        <button
          type="button"
          className="pixel-btn rotate-btn"
          aria-label="Rotate right"
          aria-keyshortcuts="E"
          title="Rotate right (E)"
          onClick={() => turn(1)}
        >
          <RotateMark way="right" />
        </button>
      </div>
    </div>
  );
}
