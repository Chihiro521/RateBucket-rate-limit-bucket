import { FRAME_SIZE, PADDING, rigArtwork, stamp, type Artwork, type GestureSources } from "./artwork";
import { accents, book, butterfly, patSatchel } from "./accents";
import {
  armJoints, bow, chestTransform, forearm, hair, headTransform, rabbit, rightFingertip,
  satchelJoints, seatedLegsAndSkirt, shoulderStrap, throat, toy, upperArm
} from "./skeleton";
import { expression } from "./expression";
import { symbolAccents } from "./kaomojiArt";
import type { Action, Pose } from "./motion";
import { bareHead, carriedHat, envelope, glint, reachProp, storyEffects, type Prop, type Story } from "./stories";
import type { Offset } from "./panelMotion";
import { drawRim } from "./panelGrip";

export type ExtraArt = { offset?: Offset; prop?: Prop; story?: Story };

export { ART_SIZE, FRAME_SIZE, PADDING } from "./artwork";

export class MascotRenderer {
  private readonly art: Artwork;
  private readonly c: CanvasRenderingContext2D;

  constructor(readonly canvas: HTMLCanvasElement, private readonly source: HTMLImageElement, sources: GestureSources) {
    const context = canvas.getContext("2d");
    if (!context || !source.naturalWidth) throw new Error("Mascot artwork unavailable");
    this.c = context;
    this.art = rigArtwork(source, sources);
  }

  private torso(pose: Pose): void {
    const { c, art } = this;
    c.save();
    headTransform(c, pose);
    stamp(c, art.nape);
    c.restore();
    c.save();
    chestTransform(c, pose);
    throat(c, pose);
    stamp(c, art.jacketTop);
    bow(c, art, pose);
    c.restore();
  }

  private face(pose: Pose, effects: boolean, prop?: Prop): void {
    const { c, art } = this;
    c.save();
    headTransform(c, pose);
    if (prop?.id === "pet" && prop.lift > 0) bareHead(c, art);
    else hair(c, art, pose);
    expression(c, this.source, pose);
    if (effects && pose.kaomoji) symbolAccents(c, pose.kaomoji);
    c.restore();
  }

  draw(pose: Pose, action: Action | null = null, elapsed = 0, effects = true, extra: ExtraArt = {}) {
    const { c, canvas, art } = this;
    c.save();
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.scale(canvas.width / FRAME_SIZE, canvas.height / FRAME_SIZE);
    c.translate(PADDING, PADDING);
    const { prop, offset, story } = extra;
    c.imageSmoothingQuality = "high";
    c.lineCap = "round";
    c.lineJoin = "round";
    if (offset?.rim) {
      drawRim(c, art, pose, offset, offset.rim, () => {
        this.torso(pose);
        this.face(pose, effects);
        if (effects && action) accents(c, action, elapsed, pose);
      });
      c.restore();
      return;
    }
    if (offset) c.translate(offset.dx, offset.dy);
    const sides = ["left", "right"] as const;
    const joints = {
      left: armJoints(art.left, "left", pose.left, pose),
      right: armJoints(art.right, "right", pose.right, pose)
    };
    if (story && prop) {
      for (const side of sides) joints[side] = reachProp(joints[side], side, pose, prop, story);
    }
    const drawBunny = (opacity: number) => {
      if (!prop?.bunny || !opacity) return;
      const { x, y, scale } = prop.bunny;
      c.save();
      c.globalAlpha *= opacity;
      c.translate(x, y);
      c.scale(scale, scale);
      c.translate(-448, -410);
      toy(c, art, pose);
      c.restore();
    };
    const behind = prop?.bunny?.behind ?? 0;
    if (behind) drawBunny(behind);
    const foreground = (side: typeof sides[number]) => {
      const { carry, curl, rise } = pose[side];
      return carry > 0 || curl > 0 || rise >= 0.4;
    };
    for (const side of sides) {
      upperArm(c, art, side, joints[side], pose);
      if (!foreground(side)) forearm(c, art, side, joints[side], pose[side]);
    }
    seatedLegsAndSkirt(c, art, pose);
    const bag = satchelJoints(pose, prop?.id === "pet" ? 0.75 * prop.lift : undefined);
    if (!bag.tuck) shoulderStrap(c, art, bag);
    this.torso(pose);
    if (!bag.tuck) rabbit(c, art, pose, bag, !!prop?.bunny);
    this.face(pose, effects, prop);
    if (prop?.id === "pet" && prop.lift > 0) carriedHat(c, art, pose, prop.lift);
    for (const side of sides) {
      if (foreground(side)) forearm(c, art, side, joints[side], pose[side]);
    }
    if (bag.tuck) {
      // The wrist passes behind the bag on its way to the lap. Once
      // clear of the buckle, hold both book corners in front of the ears.
      const gathered = pose.left.carry >= 0.55;
      if (!gathered) book(c, art, pose, joints.left.wrist, joints.right.wrist, !prop);
      shoulderStrap(c, art, bag);
      rabbit(c, art, pose, bag, !!prop?.bunny);
    }
    const left = joints.left.wrist, right = joints.right.wrist;
    if (prop?.id === "letter") envelope(c, left, right, prop.lift, prop.open);
    if (prop?.bunny) drawBunny(1 - behind);
    if (prop?.pat) patSatchel(c, art, right, prop.pat);
    if (bag.tuck && pose.left.carry >= 0.55) book(c, art, pose, left, right, !prop);
    if (effects && action === "butterfly") butterfly(c, elapsed, rightFingertip(joints.right));
    if (effects && action) accents(c, action, elapsed, pose);
    if (offset?.star) glint(c, offset.star.x, offset.star.y, offset.star.size);
    if (prop && story) storyEffects(c, prop, story);
    c.restore();
    return joints;
  }
}
