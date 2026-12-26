// All pivots and proportions are defined by the original 768 px mascot. Only
// hands, sleeves and a book are sampled from the supporting illustrations.
import type { Point } from "./motion";

export const ART_SIZE = 768;
export const PADDING = 64;
export const FRAME_SIZE = ART_SIZE + PADDING * 2;

export type Ink = CanvasRenderingContext2D;
type Color = string | CanvasGradient | CanvasPattern;

export function shape(c: Ink, d: string, fill: Color | null, stroke?: Color, width = 1): void {
  const path = new Path2D(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(path);
  }
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke(path);
  }
}

export function oval(c: Ink, x: number, y: number, rx: number, ry: number, color: Color): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}

export function gradient(c: Ink, x: number, y: number, xx: number, yy: number, ...colors: string[]): CanvasGradient {
  const g = c.createLinearGradient(x, y, xx, yy);
  colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s));
  return g;
}

export function rotateAt(c: Ink, pivot: Point, angle: number): void {
  c.translate(pivot.x, pivot.y);
  c.rotate(angle);
  c.translate(-pivot.x, -pivot.y);
}

export function rotatePoint(p: Point, pivot: Point, angle: number): Point {
  const dx = p.x - pivot.x, dy = p.y - pivot.y;
  return {
    x: pivot.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: pivot.y + dx * Math.sin(angle) + dy * Math.cos(angle)
  };
}

export type Cutout = { x: number; y: number; bitmap: HTMLCanvasElement };
export function stamp(c: Ink, part: Cutout): void {
  c.drawImage(part.bitmap, part.x, part.y);
}

export type GestureSources = { wave: HTMLImageElement; hat: HTMLImageElement; read: HTMLImageElement };

// Reused by the butterfly when it perches on the mirrored index finger.
export const raisedIndex = { base: { x: 438, y: 427 }, tip: { x: 427, y: 386 } };

export function rigArtwork(image: HTMLImageElement, gestures: GestureSources) {
  function detail(source: HTMLImageElement, x: number, y: number, w: number, h: number, outline: string, finish?: (c: Ink) => void): Cutout {
    const bitmap = image.ownerDocument.createElement("canvas");
    bitmap.width = w;
    bitmap.height = h;
    const c = bitmap.getContext("2d")!;
    c.translate(-x, -y);
    c.drawImage(source, x, y, w, h, x, y, w, h);
    finish?.(c);
    c.globalCompositeOperation = "destination-in";
    c.fillStyle = "black";
    c.fill(new Path2D(outline));
    return { x, y, bitmap };
  }

  // The knuckles overlap the painted palm. Keep each finger separate so a
  // changing spread never scales the entire hand or the cuff.
  const palm = detail(gestures.wave, 400, 420, 69, 74,
    "M403 451L409.5 440L419.5 430L431.5 425L445 423Q451 433 459 439Q466 450 459 469L459 479Q443 493 427 489L425 479L406 461Z");
  const thumb = detail(gestures.wave, 437, 409, 32, 56, "M448 443L450 421L456 412L462 411L468 417L466 452Q465 460 458 464L447 461L440 458Z");
  const raisedHand = { palm, thumb };
  const fingers = [
    { ...raisedIndex,
      art: detail(gestures.wave, 419, 382, 32, 54, "M431.5 425L421 397V382H437L449 421L445 430L432 432Z") },
    { base: { x: 425, y: 431 }, tip: { x: 406, y: 390 },
      art: detail(gestures.wave, 398, 384, 39, 60, "M419.5 430L399 398V387L411 386L425 404L431.5 425L431 432L422 438Z") },
    { base: { x: 415, y: 438 }, tip: { x: 392, y: 405 },
      art: detail(gestures.wave, 386, 401, 46, 54, "M410 441L388 415V402L401 402L419.5 430L424 437L414 446Z") },
    { base: { x: 408, y: 448 }, tip: { x: 385, y: 429 },
      art: detail(gestures.wave, 379, 422, 41, 41, "M380 423L396 424L410 440L416 446L408 454L380 439Z") }
  ];
  // Keep the two different hands and button placements from the painting.
  // The narrow overlaps run inside folds, away from the outer silhouette.
  const hatHands = {
    left: detail(gestures.hat, 409, 196, 55, 145,
      "M411 284V226L440 211L453 201Q458 200 458 208C458 217 446 219 441 229Q457 218 458 223Q459 228 445 244L442 256Q447 274 454 286Q460 298 453 313L448 334L419 328Z"),
    right: detail(gestures.hat, 744, 194, 66, 144,
      "M767 332Q764 315 757 300C753 282 766 269 765 258L758 244L748 236Q744 222 765 235L751 218Q746 212 751 208Q752 195 761 201L764 200Q784 209 791 222Q797 236 801 253L797 313L799 321Z")
  };
  const hatSleeves = {
    left: detail(gestures.hat, 366, 315, 103, 190,
      "M366 370L408 319L416 321Q427 334 450 332L455 334L450 369Q467 393 452 410C461 433 448 480 423 482C390 487 374 460 366 423Z"),
    right: detail(gestures.hat, 749, 312, 108, 190,
      "M759 333Q780 331 800 320L809 315L855 363V418C843 465 823 480 800 480C773 480 751 433 763 411Q749 394 768 367Z")
  };
  // Complete the shoulder under the collar and the inner fold that the
  // bodice normally hides. Bake the woven surface once in painting space.
  const cap = "M712 431C735 424 749 447 760 474C771 501 778 529 777 550C775 578 754 590 731 590C705 591 686 575 685 550L677 495Q670 442 712 431Z";
  const upper = detail(gestures.read, 675, 426, 112, 170, cap, c => {
    c.drawImage(gestures.read, 704, 479, 48, 79, 675, 426, 112, 170);
    c.save();
    c.clip(new Path2D("M712 444Q722 431 730 437C751 459 765 504 771 539C777 570 737 586 706 570Q689 541 694 469Z"));
    c.drawImage(gestures.read, 675, 426, 112, 170, 675, 426, 112, 170);
    c.restore();
    shape(c, cap, gradient(c, 680, 513, 779, 502, "#101323ad", "#151a2e25", "#36446d0a", "#2a324618", "#17132668"), "#161622e0", 3);
    shape(c, "M690 538Q677 451 714 435C686 461 698 496 690 538Z", "#10172958");
    shape(c, "M687 484C689 450 708 427 728 435Q701 431 687 484", "#77707b46");
    shape(c, "M699 550Q721 532 731 500Q727 536 699 550", "#12131f54");
    shape(c, "M697 561Q718 536 752 547Q720 534 697 561", "#75677636");
    shape(c, "M759 477Q772 511 772 536C765 516 771 511 759 477", "#8e809143");
  });

  // Continue the outside of the puff around the elbow. The edge hidden
  // by the upper arm in the wave painting appears when the arm straightens.
  const puffOutline = "M418 486Q435 495 457 480L462 476Q466 477 471 494C493 504 487 534 493 548C501 595 485 627 458 627C426 627 410 594 401 557C395 535 395 511 417 496Z";
  const puff = detail(gestures.wave, 393, 469, 116, 178, puffOutline, c => {
    c.save();
    c.globalCompositeOperation = "destination-over";
    c.drawImage(gestures.wave, 419, 512, 58, 62, 394, 493, 109, 140);
    c.restore();
    const fold = "M398 560C420 574 430 604 452 610Q478 608 495 566V635H398Z";
    c.save();
    c.clip(new Path2D(fold));
    c.drawImage(gestures.wave, 421, 511, 61, 70, 396, 557, 106, 82);
    shape(c, fold, gradient(c, 403, 598, 495, 600, "#14142797", "#17192e52", "#19162772"));
    c.restore();
    shape(c, "M398 535Q397 506 419 494C408 508 408 512 398 535", "#17172c89");
    shape(c, "M411 572C426 584 432 606 452 610Q435 614 411 572", "#13162472");
    shape(c, "M462 611Q483 588 489 565Q490 590 462 611", "#17182c5e");
    shape(c, "M417 496C395 511 395 535 401 557C410 594 426 627 458 627C485 627 501 595 493 548", null, "#131423d9", 2.8);
  });
  const lapCuff = detail(gestures.read, 455, 658, 48, 62,
    "M459 693Q458 673 484 663Q490 661 492 669L496 678Q497 681 492 682Q479 683 475 700L480 714Q459 710 459 693Z");
  const lapSleeve = detail(gestures.read, 431, 550, 111, 178,
    "M462 596C474 572 515 574 531 599C545 625 537 650 518 668Q510 681 497 688Q481 683 475 701Q473 708 461 697Q432 683 438 640Z", c => {
      // The book and cuffs move separately. Continue the fold across the
      // corner hidden by the cover in the seated reference.
      c.save();
      c.clip(new Path2D("M485 640Q502 620 524 630L543 635V695H481Q486 686 485 640Z"));
      c.translate(543, 0);
      c.scale(-1, 1);
      c.drawImage(gestures.read, 448, 622, 36, 48, 0, 623, 64, 72);
      c.restore();
      c.save();
      c.clip(new Path2D("M487 662L509 669L497 688L487 686Z"));
      c.drawImage(gestures.read, 475, 662, 14, 26, 487, 662, 21, 26);
      c.restore();
      shape(c, "M485 641Q505 623 530 638Q504 628 489 649Z", "#14152280");
      shape(c, "M494 674Q494 643 528 640Q504 647 494 674", "#12152942");
      shape(c, "M501 679Q524 666 538 632L538 669L494 692Z", "#131b2673");
      shape(c, "M497 688Q510 681 518 668Q535 651 536 627", null, "#120f23aa", 2.8);
      // The button is part of the wrist, not the foreshortened sleeve.
      c.save();
      c.clip(new Path2D("M455 684L469 677L477 690L466 705L455 698Z"));
      c.drawImage(gestures.read, 449, 631, 23, 29, 454, 676, 24, 31);
      c.restore();
    });
  const book = detail(gestures.read, 474, 629, 202, 116,
    "M486 642L492 640L507 633Q536 634 568 659Q589 640 639 636L647 642L655 643L649 685L607 703L617 726L567 742L531 723L538 704L498 687Z");
  const holdL = detail(gestures.read, 465, 673, 76, 67,
    "M474 700Q478 683 496 681L500 686L527 699Q532 701 530 706Q537 708 533 716Q535 720 525 724L518 729Q490 741 474 700Z");
  const holdR = detail(gestures.read, 603, 680, 81, 63,
    "M650 686Q665 686 677 709Q654 740 634 732L615 725Q607 724 609 719Q606 714 612 711Q607 706 619 701Z");

  function piece(x: number, y: number, w: number, h: number, path: string, finish?: (c: Ink) => void): Cutout {
    return detail(image, x, y, w, h, path, finish);
  }

  // Leave the neck behind the chin and the back of the collar behind the hair.
  const strandPath = "M280 174L276 212L283 245H262V175Z";
  const tailPath = "M479 196L487 191L496 188L505 218L487 223Z";
  const strand = piece(260, 172, 25, 74, strandPath);
  const hatTail = piece(477, 186, 29, 38, tailPath);
  // The painted bob is occluded by the collar. Its back locks swing behind
  // the neck while the two long ends in the foreground brush the shoulders.
  const nape = piece(323, 212, 103, 54,
    "M324 220H425L418 243Q413 255 405 258Q408 255 409 249Q404 258 395 259L399 254Q396 256 388 257L364 258Q355 257 350 253L353 257Q345 255 340 248Q343 254 346 257Q334 255 328 246Z", c => {
      c.fillStyle = gradient(c, 332, 240, 420, 234, "#615951", "#6c6b65", "#484440", "#574f47", "#666560", "#464441");
      c.fillRect(323, 212, 103, 54);
      shape(c, "M330 229Q337 248 345 253Q338 243 337 230ZM343 234Q347 252 361 256Q349 247 351 229Z", "#4037305e");
      shape(c, "M352 234Q353 251 369 257Q355 247 358 231ZM405 227Q407 244 398 255Q411 245 410 224Z", "#92877b4c");
      shape(c, "M411 224Q416 245 409 251Q413 241 411 224ZM339 233Q341 249 355 256Q341 243 339 233Z", "#2d282268");
    });
  const head = piece(250, 18, 265, 258,
    "M250 18H515V264L454 257L441 258L433 252L425 252Q418 260 404 261Q412 255 414 241L401 241L399 239.8Q383 249.5 372 251.6Q353 250.7 337.7 245.1Q339.2 251 343.6 255.8Q336 254 335 249Q335 253 340 258.6Q331.4 256.7 327.6 250.1L320 265L284 273L250 250Z", c => {
      c.save();
      c.globalCompositeOperation = "destination-out";
      c.fill(new Path2D("M279 178L275 213L282 242H262V178Z" + "M480 196L488 193L495 190L505 218L487 223Z"));
      c.restore();
    });

  const earLeft = "M422 395C414 390 402 381 401.7 368C401 358 408 357 414 362Q424 369 429 388Z";
  const earRight = "M442 387C438 372 438 355 447 354.5C456 353 460 372 454 387Z";
  const bunnyShape = "M416.4 408C416 394 428 382 441 382.6C458 382 468 393 468.3 408.5Q469 418 459.5 425L465 426.5L466.4 430Q476 436 480 444Q482 454 473 454L485.5 468Q489 478 479 481.5Q471 484 466 475L462 465L458.4 466L464.6 478Q467 488 456 488.4Q448 490 445.7 482L440 466L437.5 463.5Q435 468 427.5 466.5Q420 466 422.3 451Q423.5 439 430 430Q416 424 416.4 408Z";
  const bunny = piece(410, 378, 83, 118, bunnyShape);
  // Cache the soft contact shadow once, with room for the blurred edges.
  const rabbitShade = { x: 406, y: 374, bitmap: image.ownerDocument.createElement("canvas") };
  rabbitShade.bitmap.width = 92;
  rabbitShade.bitmap.height = 124;
  const shade = rabbitShade.bitmap.getContext("2d")!;
  shade.translate(-rabbitShade.x, -rabbitShade.y);
  shade.filter = "blur(1.6px)";
  shape(shade, bunnyShape, "#472810");
  const rabbitL = piece(397, 356, 36, 46, earLeft);
  const rabbitR = piece(432, 349, 34, 48, earRight);
  // The painted rabbit overlaps both the sleeve and the skirt. Continue
  // the jacket on both pieces so there is no stationary pair of ears or
  // second head behind the moving toy.
  function behindRabbit(c: Ink): void {
    c.save();
    c.clip(new Path2D("M397 356L413 355L432 383L438 380L436 352L457 349L461 378L458 385Q477 399 468 422L416 425L413 396L396 383Z"));
    c.drawImage(image, 393, 310, 35, 46, 397, 354, 36, 46);
    c.drawImage(image, 433, 303, 32, 46, 433, 348, 32, 46);
    c.drawImage(image, 413, 305, 57, 43, 413, 390, 60, 44);
    shape(c, "M436 364Q443 400 452 423L477 424L477 380Q460 399 436 364Z",
      gradient(c, 440, 391, 466, 388, "#0c0e18a5", "#17182511"));
    c.restore();
  }

  // Trace the opening of the collar, leaving room for the moving throat
  // behind it. The original chin is carried only by the head cutout.
  const collar = "L326 268L356 251Q359 248.4 367.4 250L367.4 255.6L363.9 259.1L372 269.3L399.4 249.7L399.4 241.6Q406 239.5 411 243.4L414 248L446 262";
  // In jacket space the two sleeve caps emerge just under the collar tips.
  // Leave the outside of each shoulder open all the way up to the hat.
  const sleeveOpening = new Path2D("M0 0H224L305 242Q321 269 326 271H439Q451 264 468 217L544 0H768V768H0Z");
  const hem = "Q294 404 314 396L320 372L324 320Q313 282 318 278L325 270" + collar +
    "L447 265Q453 275 448 283Q423 288 425 327L433 360L439 382Q454 381 462 391Q469 397 468 413Q486 435 500 477L501 480L513 491L524 566H213L218 525Z";
  const seated = "M230 493Q259 468 269 448" + hem;
  // At rest the palm overlaps the lace. When it lifts, expose the clean
  // hem along the inside of the ink line, without a remnant of the thumb.
  const uncovered = "M230 493C253 470 258 474 269 448" + hem;
  // Separate the scalloped front edge from the legs. A narrow overlap
  // above the embroidery lets the fold follow a lifted knee.
  const laceEdge = "M258 510Q266 513 269 500Q276 501 277 492Q283 492 285 484Q292 489 299 482Q305 488 313 485Q316 494 325 491Q329 492 333 487Q341 491 347 485Q352 491 359 488Q360 493 365 492Q366 500 375 499Q374 507 382 507Q383 516 391 514L395 520";
  const lace = piece(256, 449, 142, 76, laceEdge + "L398 467L332 449L263 471Z");
  function front(c: Ink): void {
    behindRabbit(c);
    // Continue the pleat under the bag. Only the reading pose exposes it.
    c.save();
    c.clip(new Path2D(satchelOutline + strapOutline));
    c.fillStyle = c.createPattern(fabric, "repeat") ?? "#202934";
    c.fillRect(352, 365, 158, 148);
    c.drawImage(image, 377, 333, 18, 17, 374, 378, 18, 17);
    shape(c, "M407 402Q426 487 401 522L420 522Q436 465 407 402", "#12182799");
    c.restore();
    c.save();
    c.globalCompositeOperation = "destination-out";
    c.fill(new Path2D("M245 514Q253 517 258 509L274 488Q296 468 325 483Q360 468 384 501L395 519Q398 523 402 520L409 531V540H245Z"));
    c.restore();
  }
  const lining = piece(246, 472, 161, 58,
    "M247 511L291 473L357 476L405 520Q400 526 393 525Q387 528 381 525Q373 529 367 524Q361 527 352 524Q344 529 337 525Q330 528 323 524Q317 528 311 523Q304 526 296 522Q287 526 279 522Q272 524 267 520Q260 522 259 516Q251 518 247 511Z",
    c => {
      c.fillStyle = gradient(c, 321, 491, 320, 527, "#412b28", "#1a1d24", "#252832", "#916f5a");
      c.fillRect(246, 472, 161, 58);
      // Repeat a small fold from the original underside under the
      // moving legs. Follow the slope of the painted back edge.
      for (let x = 246; x < 407; x += 12) {
        const edge = 521 + 0.047 * (x - 266);
        c.drawImage(image, 268, 506, 6, 14, x, edge - 17, 12.5, 19);
      }
      shape(c, "M246 498L407 502V517L246 512Z",
        gradient(c, 328, 504, 328, 516, "#231f25", "#2323303b", "#1e233100"));
    });
  // Continue the shaded part of each thigh behind the lace. Keep the
  // highlights on the painted knees and the original sock outlines.
  const thighL = piece(272, 462, 61, 74,
    "M284 462H332L327 496L325 518L322 529L276 529L275 518L278 493Z", c => {
      shape(c, "M272 459H334V501L325 502Q303 481 275 504Z",
        gradient(c, 305, 476, 305, 499, "#ac6248", "#edb08b", "#f7ccad"));
      shape(c, "M275.5 521Q277 491 285 469M325 504L330 470", null, "#794435", 1.7);
    });
  const thighR = piece(323, 462, 64, 76,
    "M330 462H380L381 508L377 518L380 533L330 537L325 517L325 501Z", c => {
      shape(c, "M323 460H385V516L376 511Q350 484 324 504Z",
        gradient(c, 349, 481, 346, 504, "#b3674e", "#e9a67d", "#f8ccae"));
      shape(c, "M325 511Q325 489 332 473M377 518L381 504L379 465", null, "#804432", 1.9);
    });
  const jacketTop = piece(282, 219, 187, 157, seated, behindRabbit);

  // When a palm supports her on the capsule it stays exactly where it was
  // painted. The two original sleeves can be lifted independently.
  const left = {
    shoulder: { x: 327, y: 294 }, elbow: { x: 297, y: 384 }, wrist: { x: 254, y: 463 },
    support: piece(208, 254, 128, 249, "M209 274H336V478H268V490H207Z")
  };
  // Keep the pale rim of the collar exclusively on the moving jacket.
  const right = {
    shoulder: { x: 443, y: 287 }, elbow: { x: 482, y: 376 }, wrist: { x: 511, y: 463 },
    support: piece(400, 253, 166, 243, "M416 291Q430 272 441 265.5L447 267L563 264L566 491L415 491Z", behindRabbit)
  };
  // Use the unobscured palm for the few frames when a hand first lifts.
  // The left palm in the source is partly behind the lace.
  const liftingHand = piece(491, 451, 75, 46, "M504 469L519 461L564 466V497L519 488L505 477Z");
  const satchelOutline = "M399.5 410L409 402.5L414 403.8Q438 394 466.4 414Q478 425 486.6 440.7L486.4 444Q505 473 498 482Q495 489 485 493Q459 505 441 505Q420 505 418.5 492Q410 468 405 424Q401 421 399.5 410Z";
  const strapOutline = "M362 363L376 353L414 405L401 415Z";
  const strap = piece(360, 352, 56, 66, strapOutline);
  const fabric = image.ownerDocument.createElement("canvas");
  fabric.width = 42;
  fabric.height = 58;
  const material = fabric.getContext("2d")!;
  material.translate(21, 29);
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      material.save();
      material.scale(x, y);
      material.drawImage(image, 437, 311, 21, 29, 0, 0, 21, 29);
      material.restore();
    }
  }
  const skirtBase = piece(210, 368, 320, 170, seated, front);
  const uncoveredSkirt = piece(210, 368, 320, 170, uncovered, front);
  // Keep the painted buckle, side gusset, piping and outer stitches intact.
  // Reconstruct only the leather hidden by the toy and its contact shadow.
  const satchel = piece(396, 394, 108, 115, satchelOutline, c => {
    c.save();
    c.clip(new Path2D("M415.5 395H470L468 417L462 425Q475 432 482 445L482 458L488 467Q491 480 481 484L469 487L462 492.4L451 492Q445 489 440 475Q419 475 420.5 448L424 434Q415.5 425 415.5 395Z"));
    c.fillStyle = gradient(c, 433, 413, 458, 489, "#a77535", "#c99344", "#e1b566", "#e2b762", "#cc9f50");
    c.fillRect(410, 392, 85, 107);
    c.globalAlpha = 0.19;
    c.drawImage(image, 415, 440, 7, 34, 419, 427, 70, 67);
    c.globalAlpha = 1;
    shape(c, "M408 400Q431 388 465 413L473 419L445 400L415 407Z", "#815228");
    shape(c, "M420.2 425Q426 452 436.7 479M424.2 425Q430 452 440.2 479", null, "#805020c4", 1.25);
    shape(c, "M422 425Q428 452 438.3 479", null, "#ffdb8d92", 1.7);
    shape(c, "M415 415Q454 400 475 417L487 442Q477 447 430 448Q424 446 421 431Z",
      gradient(c, 453, 417, 441, 449, "#a47034", "#cc964d", "#e1b766"), "#93622f", 1.2);
    shape(c, "M425 436Q425 444 432 444Q466 445 483 439", null, "#f2cc79b8", 1.15);
    c.restore();
  });
  const bowL = piece(350, 280, 23, 43, "M368 285L370 284L365 319L353 315L357 300Z");
  const bowR = piece(369, 281, 23, 43, "M372 285L376 285L385 300L388 316L375 320Z");
  const jacket = piece(350, 282, 43, 44, "M369 288L365 320L353 316L361 300ZM372 286L375 320L388 317L383 301Z", c => {
    c.fillStyle = c.createPattern(fabric, "repeat") ?? "#202934";
    c.fillRect(350, 282, 43, 44);
  });
  return {
    head, nape, hatTail, strand, skirtBase, uncoveredSkirt, jacketTop, sleeveOpening, strap, satchel,
    satchelOutline: new Path2D(satchelOutline), bunny, rabbitShade, bowL, bowR, jacket, rabbitL, rabbitR, left, right,
    liftingHand, raisedHand, fingers, hatHands, hatSleeves, upper, puff, lapSleeve, lapCuff, book, holdL, holdR,
    lining, lace, thighL, thighR,
    shinL: piece(235, 491, 92, 173, "M275 516Q279 492 301 493Q323 493 325 516L325 520L322 528L320 553L298 653L242 651L255 550L273 523Z"),
    shinR: piece(323, 491, 81, 173, "M325 517Q326 492 349 494Q375 495 377 517L390 570L397 653L341 656L329 535Z"),
    footL: piece(222, 623, 87, 115, "M247 634L302 639L310 732L230 738L221 660Z"),
    footR: piece(303, 630, 99, 112, "M324 640L394 635L401 733L305 742Z")
  };
}

export type Artwork = ReturnType<typeof rigArtwork>;
