import { describe, expect, it } from "vitest";
import { actionNames } from "../src/content/mascot/companionText";
import { durations, samplePose } from "../src/content/mascot/motion";
import {
  fullPlacement, onFigure, onPanel, panelPlacement, perform, sideEdge, signatureDuration, topEdge
} from "../src/content/mascot/panelMotion";
import { armJoints, headPoint, headPosition } from "../src/content/mascot/skeleton";
import { advanceStory, answer, finishTime, reachProp, startStory, storyPose, storyTimeout } from "../src/content/mascot/stories";
import { milestones } from "../src/storage/companion";

const icon = { x: 14, y: 19, width: 23, height: 23 };
const viewport = { width: 1200, height: 760 };
const panel = { x: 802, y: 184, width: 390, height: 520 };
const segment = {
  left: { shoulder: { x: 327, y: 294 }, elbow: { x: 297, y: 384 }, wrist: { x: 254, y: 463 } },
  right: { shoulder: { x: 443, y: 287 }, elbow: { x: 482, y: 376 }, wrist: { x: 511, y: 463 } }
};

describe("one mascot, three different panel performances", () => {
  it("anchors a mirrored grip on the actual vertical edge, even on a short panel", () => {
    for (const x of [8, 802]) for (const height of [132, 162, 520]) {
      const box = { ...panel, x, height };
      const p = panelPlacement(box, viewport, icon);
      expect(p.form).toBe("side");
      expect(p.flip).toBe(x === 8);
      const contact = p.x0 + sideEdge * p.scale;
      expect(p.x + (p.flip ? p.width - contact : contact)).toBeCloseTo(p.flip ? box.width : 0);
      expect(box.x + p.x).toBeGreaterThanOrEqual(8);
      expect(box.x + p.x + p.width).toBeLessThanOrEqual(viewport.width - 8);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y + p.height).toBeLessThanOrEqual(height);
      expect(p.width - contact).toBeLessThan(10);
    }
  });

  it.each([320, 360, 390, 412])("keeps just the fingers over the top edge or uses a title avatar at %ipx", width => {
    const screen = { ...viewport, width };
    const box = { ...panel, width: width - 16, x: 8 };
    const up = panelPlacement(box, screen, icon);
    expect(up.form).toBe("peek");
    expect(up.y + up.y0 + topEdge * up.scale).toBeCloseTo(0, 6);
    expect(up.y + up.height).toBeGreaterThan(0);
    expect(up.y + up.height).toBeLessThan(10);
    expect(box.y + up.y).toBeGreaterThan(0);
    const tight = panelPlacement({ ...box, y: 8 }, screen, icon, "peek");
    expect(tight.form).toBe("badge");
    expect(tight.x + tight.width / 2).toBe(icon.x + icon.width / 2);
    expect(tight.y + tight.height / 2).toBe(icon.y + icon.height / 2);
    expect(tight.width).toBeLessThanOrEqual(30);
    expect(panelPlacement({ ...box, y: 78 }, screen, icon, "badge").form).toBe("badge");
    expect(panelPlacement({ ...box, y: 90 }, screen, icon, "badge").form).toBe("peek");
  });

  it("immediately yields space but keeps the smaller form near a breakpoint", () => {
    const at = (space: number, previous: "side" | "peek") =>
      panelPlacement({ ...panel, x: space + 8 }, { width: panel.width + space + 16, height: 760 }, icon, previous).form;
    expect(at(99, "side")).toBe("peek");
    expect(at(100, "side")).toBe("side");
    expect(at(109, "peek")).toBe("peek");
    expect(at(110, "peek")).toBe("side");
    const chip = fullPlacement("chip", 75, 17, 154);
    expect(chip.x + chip.width / 2).toBeCloseTo(75);
    expect(chip.y + chip.y0).toBeCloseTo(17);
  });

  it("curls the two hands one after the other before the hat clears the top", () => {
    const at = (time: number) => perform(samplePose(time, null, 0), "peek", time, "lively");
    const [left, right] = at(220).rim!.grips;
    expect(left.reach).toBeGreaterThan(0.98);
    expect(left.curl).toBeGreaterThan(0);
    expect(left.curl).toBeLessThan(0.5);
    expect(right.reach).toBeLessThan(0.3);
    expect(right.curl).toBe(0);
    const hold = at(490);
    expect(hold.rim!.grips.every(g => g.curl > 0.95)).toBe(true);
    expect(hold.dy + 38).toBeGreaterThan(topEdge);
    expect(at(1180).dx).toBeLessThan(-12);
    expect(at(1180).dy).toBeLessThan(15);
    expect(at(1940).dy).toBeGreaterThan(90);
    expect(at(2620).dx).toBeGreaterThan(12);
    for (let t = 500; t < 4120; t += 55) {
      const g = at(t).rim!.grips;
      expect(g.map(({ x, y }) => [x, y])).toEqual([[left.x, topEdge], [right.x, topEdge]]);
      expect(g.every(hand => hand.curl >= 0.77 && hand.reach === 1)).toBe(true);
    }
  });

  it("peeks from the side first, then glances at Bunny and smiles together", () => {
    const first = perform(samplePose(0, null, 0), "side", 0, "normal");
    const curious = samplePose(1000, null, 0);
    const out = perform(curious, "side", 1000, "normal");
    const happy = samplePose(2590, null, 0);
    const pair = perform(happy, "side", 2590, "normal");
    expect(first.rim!.grips[0].reach).toBe(0);
    expect(out.rim!.grips[0].x).toBe(sideEdge);
    expect(out.dx).toBeLessThan(first.dx - 150);
    expect(out.rim!.angle).toBeLessThan(-0.4);
    expect(out.rim!.bunny!.x).toBeGreaterThan(sideEdge + 60);
    expect(curious.gazeY).toBeGreaterThan(0.5);
    expect(pair.rim!.bunny!.x).toBeLessThan(sideEdge - 25);
    expect(pair.rim!.grips[0].x).toBe(sideEdge);
    expect(happy.lidL).toBe(1);
    expect(happy.bunnyEyes).toBe(1);
    expect(happy.smile).toBe(1);
  });

  it("keeps the grip in place for reactions and lets a tap control the expression", () => {
    for (const form of ["side", "peek"] as const) {
      const t = 2500;
      const p = samplePose(t, "giggle", 370);
      const before = structuredClone(p);
      const reaction = perform(p, form, t, "normal", true, true);
      const ordinary = perform(samplePose(t, null, 0), form, t, "normal");
      expect(reaction.rim?.grips).toEqual(ordinary.rim?.grips);
      expect([p.smile, p.lidL, p.lidR, p.blush]).toEqual([before.smile, before.lidL, before.lidR, before.blush]);
    }
  });

  it("tracks a star and winks in the title without moving the legs", () => {
    const pose = samplePose(0, null, 0);
    const star0 = perform(samplePose(0, null, 0), "badge", 250, "lively").star!;
    const star1 = perform(pose, "badge", 1200, "lively").star!;
    expect(star1.x).toBeGreaterThan(star0.x);
    expect(pose.lidL).toBeGreaterThan(0.96);
    expect(pose.lidR).toBeLessThan(0.05);
    expect(pose.kneeR).toEqual(samplePose(0, null, 0).kneeR);
  });

  it("settles into the still pose and starts the next idle cycle without hiding again", () => {
    for (const form of ["side", "peek", "badge"] as const) {
      for (const level of ["quiet", "normal", "lively"] as const) {
        const end = signatureDuration[form];
        const base = samplePose(end, null, 0);
        const pose = structuredClone(base);
        const off = perform(pose, form, end, level);
        expect(off).toEqual(perform(structuredClone(base), form, Infinity, level));
        if (form !== "badge") {
          const next = structuredClone(base);
          expect(perform(next, form, 0, level, false)).toEqual(off);
          expect(next).toEqual(pose);
          expect(off.rim!.grips.every(g => g.curl === 1)).toBe(true);
        } else expect(pose).toEqual(base);
        for (let time = 0; time < end; time += 113) {
          const p = samplePose(time, null, 0);
          const offset = perform(p, form, time, level);
          const cheek = { x: 340, y: 229 };
          const screen = onPanel(headPosition(cheek, p), offset);
          const point = headPoint(onFigure(screen, offset), p);
          expect(point.x).toBeCloseTo(cheek.x);
          expect(point.y).toBeCloseTo(cheek.y);
        }
      }
    }
  });

  it("lists every existing action in both languages without gating old content", () => {
    expect(Object.keys(actionNames)).toHaveLength(31);
    expect(Object.keys(actionNames).sort()).toEqual(Object.keys(durations).sort());
    for (const names of Object.values(actionNames)) expect(names.every(name => name.length > 0)).toBe(true);
  });
});

describe("two-way moments", () => {
  it("queues an instant answer behind removing the hat and unfolding the letter", () => {
    const pet = startStory("pet");
    answer(pet);
    advanceStory(pet, 400);
    expect(pet.response).toBeLessThan(0);
    expect(storyPose(samplePose(400, null, 0), pet).lift).toBe(0);
    advanceStory(pet, 1070);
    expect(pet.response).toBe(0);
    expect(storyPose(samplePose(1470, null, 0), pet).lift).toBe(1);

    const letter = startStory("letter");
    answer(letter);
    answer(letter);
    advanceStory(letter, 1480);
    expect(letter.response).toBe(0);
    expect(storyPose(samplePose(1480, null, 0), letter).open).toBe(1);
  });

  it.each(milestones)("plays $id, receives one reply and smoothly returns after the answer or a timeout", ({ id }) => {
    for (const respond of [true, false]) {
      const story = startStory(id);
      advanceStory(story, 1700);
      const p = samplePose(story.time, null, 0);
      const prop = storyPose(p, story);
      expect(prop.target?.radius).toBeGreaterThan(40);
      if (respond) {
        answer(story);
        if (id === "letter") {
          expect(story.opened).toBe(true);
          expect(story.response).toBeNull();
          advanceStory(story, 540);
          expect(storyPose(samplePose(0, null, 0), story).open).toBe(1);
          answer(story);
        }
      } else {
        expect(advanceStory(story, storyTimeout - story.time)).toBe(false);
        expect(story.cancelled).toBe(true);
      }
      expect(advanceStory(story, 530)).toBe(false);
      answer(story);
      expect(story.response).toBe(530);
      expect(advanceStory(story, finishTime - 531)).toBe(false);
      const end = samplePose(story.time, null, 0);
      const state = storyPose(end, story);
      expect(end.left.rise).toBeLessThan(0.01);
      expect(end.right.rise).toBeLessThan(0.01);
      expect(state.lift).toBeLessThan(0.01);
      expect(advanceStory(story, 1)).toBe(true);
    }
  });

  it("keeps arms on the beret throughout removal, cradling and return", () => {
    const story = startStory("pet");
    const last = { left: segment.left.wrist, right: segment.right.wrist };
    for (let ms = 0; ms <= 4140; ms += 16) {
      if (ms === 1728) answer(story);
      const p = samplePose(story.time, null, 0);
      const prop = storyPose(p, story);
      for (const side of ["left", "right"] as const) {
        const j = reachProp(armJoints(segment[side], side, p[side], p), side, p, prop, story);
        const distance = Math.hypot(j.wrist.x - last[side].x, j.wrist.y - last[side].y);
        expect(distance).toBeLessThan(25);
        expect(Math.hypot(j.elbow.x - j.wrist.x, j.elbow.y - j.wrist.y)).toBeLessThan(161);
        last[side] = j.wrist;
      }
      advanceStory(story, 16);
    }
  });

  it("moves the toy behind either shoulder, returns it, then pats the satchel", () => {
    for (const side of [-1, 1]) {
      const story = startStory("hide", side);
      advanceStory(story, 1400);
      const pose = () => storyPose(samplePose(story.time, null, 0), story);
      const prop = pose();
      expect(prop.bunny?.behind).toBe(1);
      expect((prop.target!.x - 380) * side).toBeGreaterThan(95);
      answer(story);
      advanceStory(story, 1410);
      expect(pose().bunny).toBeUndefined();
      expect(pose().pat).toBeGreaterThan(0.9);
    }
  });
});
